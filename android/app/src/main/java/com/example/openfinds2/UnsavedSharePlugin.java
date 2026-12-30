package com.example.openfinds2;

import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.Manifest;
import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.util.Base64;
import android.os.Build;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "UnsavedShare", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class UnsavedSharePlugin extends Plugin {
    private static final String PLAN_ACTION = "com.example.openfinds2.OPEN_SHARED_PLAN";
    private static final AtomicReference<String> pendingPlan = new AtomicReference<>();

    /** Where Google sign-in in the phone's browser came back to (<scheme>://auth?...), until the sign-in page takes it. */
    private static final AtomicReference<String> pendingAuth = new AtomicReference<>();

    @Override
    public void load() {
        // The app was closed while the browser was open: it starts on the sign-in's own address.
        // Or it was opened from an event link's "Open in app".
        if (!rememberAuth(getActivity().getIntent())) rememberLink(getActivity().getIntent());
    }

    private boolean rememberAuth(Intent intent) {
        if (getActivity() instanceof ShareActivity || intent == null || intent.getData() == null
                || !Intent.ACTION_VIEW.equals(intent.getAction()) || !"auth".equals(intent.getData().getHost())) return false;
        String value = intent.getData().toString();
        // Taken once: a restarted screen must not try the same sign-in again.
        intent.setData(null);
        if (value.length() > 4000) return false;
        pendingAuth.set(value);
        return true;
    }

    /** What a link may open: an event (e) or a venue (place, venue). The app checks the rest (pageFromAppLink). */
    private static final java.util.List<String> LINK_HOSTS = java.util.Arrays.asList("e", "place", "venue");

    /** An event or venue link that opened the app (<scheme>://e/<id>), until the app takes it. */
    private static final AtomicReference<String> pendingLink = new AtomicReference<>();

    private boolean rememberLink(Intent intent) {
        if (getActivity() instanceof ShareActivity || intent == null || intent.getData() == null
                || !Intent.ACTION_VIEW.equals(intent.getAction()) || !LINK_HOSTS.contains(String.valueOf(intent.getData().getHost()))) return false;
        String value = intent.getData().toString();
        // Taken once: a restarted screen must not open the same event again.
        intent.setData(null);
        if (value.length() > 300) return false;
        pendingLink.set(value);
        return true;
    }

    @PluginMethod
    public void takeLink(PluginCall call) {
        JSObject result = new JSObject();
        if (!(getActivity() instanceof ShareActivity)) result.put("value", pendingLink.getAndSet(null));
        call.resolve(result);
    }

    @PluginMethod
    public void takeAuth(PluginCall call) {
        JSObject result = new JSObject();
        if (!(getActivity() instanceof ShareActivity)) result.put("value", pendingAuth.getAndSet(null));
        call.resolve(result);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (rememberAuth(intent)) {
            notifyListeners("auth", new JSObject());
            return;
        }
        if (rememberLink(intent)) {
            notifyListeners("link", new JSObject());
            return;
        }
        if (getActivity() instanceof ShareActivity) {
            notifyListeners("incoming", new JSObject());
        } else if (intent != null && PLAN_ACTION.equals(intent.getAction())) {
            notifyListeners("plan", new JSObject());
        }
    }

    @PluginMethod
    public void getShare(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject result = new JSObject();
            if (getActivity() instanceof ShareActivity activity) {
                result.put("id", activity.getShareId());
                result.put("text", activity.getSharedText());
                result.put("images", activity.getImageUris().size());
                result.put("checkpoint", activity.getCheckpoint());
            }
            call.resolve(result);
        });
    }

    /** Longest side of a screenshot sent to the AI: small enough to send quickly, big enough to read a caption. */
    private static final int MAX_SIDE = 1600;

    /**
     * The shared screenshots, shrunk and re-encoded as JPEG (which also drops the photo's hidden details such as GPS),
     * as data links the AI can read. Read off the main thread; pictures that cannot be opened are skipped.
     */
    @PluginMethod
    public void getImages(PluginCall call) {
        if (!(getActivity() instanceof ShareActivity activity) || !activity.getShareId().equals(call.getString("id"))) {
            call.reject("No shared pictures");
            return;
        }
        List<String> uris = new ArrayList<>(activity.getImageUris());
        ContentResolver resolver = activity.getContentResolver();
        new Thread(() -> {
            JSArray images = new JSArray();
            for (String uri : uris) {
                String image = shrink(resolver, Uri.parse(uri));
                if (image != null) images.put(image);
            }
            JSObject result = new JSObject();
            result.put("images", images);
            call.resolve(result);
        }, "unsaved-share-images").start();
    }

    /** One public Instagram profile page, for AI Save when Instagram refused our server. See InstagramProfilePage. */
    @PluginMethod
    public void readInstagramProfile(PluginCall call) {
        String handle = call.getString("handle");
        new Thread(() -> {
            try {
                JSObject result = new JSObject();
                result.put("html", InstagramProfilePage.read(handle));
                call.resolve(result);
            } catch (Exception | OutOfMemoryError error) {
                call.reject("Could not read the Instagram profile: " + error.getMessage());
            }
        }, "unsaved-instagram-profile").start();
    }

    /** One public TikTok post page, for AI Save when TikTok refused our server. See TikTokPostPage. */
    @PluginMethod
    public void readTikTokPost(PluginCall call) {
        String handle = call.getString("handle");
        String kind = call.getString("kind");
        String id = call.getString("id");
        new Thread(() -> {
            try {
                JSObject result = new JSObject();
                result.put("html", TikTokPostPage.read(handle, kind, id));
                call.resolve(result);
            } catch (Exception | OutOfMemoryError error) {
                call.reject("Could not read the TikTok post: " + error.getMessage());
            }
        }, "unsaved-tiktok-post").start();
    }

    private static String shrink(ContentResolver resolver, Uri uri) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream in = resolver.openInputStream(uri)) {
                if (in == null) return null;
                BitmapFactory.decodeStream(in, null, bounds);
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            BitmapFactory.Options options = new BitmapFactory.Options();
            int sample = 1;
            while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2;
            options.inSampleSize = sample;
            Bitmap bitmap;
            try (InputStream in = resolver.openInputStream(uri)) {
                if (in == null) return null;
                bitmap = BitmapFactory.decodeStream(in, null, options);
            }
            if (bitmap == null) return null;
            float scale = Math.min(1f, (float) MAX_SIDE / Math.max(bitmap.getWidth(), bitmap.getHeight()));
            if (scale < 1f) {
                Bitmap scaled = Bitmap.createScaledBitmap(bitmap,
                        Math.max(1, Math.round(bitmap.getWidth() * scale)), Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
                if (scaled != bitmap) bitmap.recycle();
                bitmap = scaled;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 72, out);
            bitmap.recycle();
            String data = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            return data.length() <= 1_400_000 ? data : null;
        } catch (Exception | OutOfMemoryError ignored) {
            return null;
        }
    }

    @PluginMethod
    public void remember(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String value = call.getString("value");
            if (getActivity() instanceof ShareActivity activity
                    && activity.getShareId().equals(call.getString("id"))
                    && value != null && value.length() <= 32000) {
                activity.setCheckpoint(value);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void dismiss(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof ShareActivity activity
                    && activity.getShareId().equals(call.getString("id"))) activity.finish();
            call.resolve();
        });
    }

    @PluginMethod
    public void working(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof ShareActivity activity
                    && activity.getShareId().equals(call.getString("id"))) {
                activity.setWorking(Boolean.TRUE.equals(call.getBoolean("working", false)));
            }
            call.resolve();
        });
    }

    /**
     * Puts the share screen behind the other app while the search carries on. Notifications are asked for so the phone can say
     * when it is done; without them the result still waits in the app's Notifications.
     */
    @PluginMethod
    public void background(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
            return;
        }
        moveBehind(call);
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        moveBehind(call);
    }

    private void moveBehind(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean moved = false;
            if (getActivity() instanceof ShareActivity activity
                    && !activity.isFinishing()
                    && activity.getShareId().equals(call.getString("id"))) {
                try {
                    AiSaveService.start(activity, activity.getShareId());
                    moved = activity.moveTaskToBack(true);
                } catch (RuntimeException ignored) {
                    // Android refused: the screen stays open.
                }
                if (moved) {
                    Toast.makeText(activity.getApplicationContext(), "AI Save is searching. We'll tell you when it's ready.",
                            Toast.LENGTH_SHORT).show();
                } else {
                    AiSaveService.stop(activity, activity.getShareId());
                }
            }
            JSObject result = new JSObject();
            result.put("moved", moved);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void ready(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof ShareActivity activity
                    && activity.getShareId().equals(call.getString("id"))) {
                // The AI Save switch in Settings (founder's plan, 20 Dec 2026).
                if (!Boolean.FALSE.equals(call.getBoolean("notify", true))) {
                    AiSaveNotifications.ready(activity, activity.getTaskId(), Boolean.TRUE.equals(call.getBoolean("found", false)));
                }
                AiSaveService.stop(activity, activity.getShareId());
            }
            call.resolve();
        });
    }

    /** The back button, passed to the web screen. */
    void requestClose() {
        notifyListeners("close", new JSObject());
    }

    @PluginMethod
    public void openPlan(PluginCall call) {
        String value = call.getString("value");
        getActivity().runOnUiThread(() -> {
            if (!(getActivity() instanceof ShareActivity activity)
                    || activity.isFinishing()
                    || !activity.getShareId().equals(call.getString("id"))
                    || value == null || value.length() > 12000) {
                call.reject("Cannot open this itinerary");
                return;
            }
            pendingPlan.set(value);
            try {
                Intent intent = new Intent(activity, MainActivity.class);
                intent.setAction(PLAN_ACTION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
                activity.finish();
                call.resolve();
            } catch (RuntimeException error) {
                pendingPlan.compareAndSet(value, null);
                call.reject("Cannot open this itinerary", error);
            }
        });
    }

    @PluginMethod
    public void takePlan(PluginCall call) {
        JSObject result = new JSObject();
        if (!(getActivity() instanceof ShareActivity)) {
            result.put("value", pendingPlan.getAndSet(null));
        }
        call.resolve(result);
    }

    /**
     * The sheet is normally hidden from recent apps, so after sharing to a chat app there was no way back to it for
     * the second button. Once something is shared it is listed there until the person closes it.
     */
    private void keepInRecents() {
        if (!(getActivity() instanceof ShareActivity)) return;
        ActivityManager manager = getActivity().getSystemService(ActivityManager.class);
        if (manager == null) return;
        for (ActivityManager.AppTask task : manager.getAppTasks()) {
            try {
                ActivityManager.RecentTaskInfo info = task.getTaskInfo();
                if (info != null && info.id == getActivity().getTaskId()) task.setExcludeFromRecents(false);
            } catch (RuntimeException ignored) {
                // The task has gone, or this phone does not allow it. Sharing still works.
            }
        }
    }

    /** A download link does nothing in the app, so the calendar file is written here and opened. */
    @PluginMethod
    public void openCalendarFile(PluginCall call) {
        String ics = call.getString("ics");
        String name = call.getString("name", "plan.ics");
        if (ics == null || ics.isEmpty() || ics.length() > 500_000) {
            call.reject("No calendar file");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "calendar");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("No folder for the calendar file");
                String safe = name == null ? "" : name.replaceAll("[^A-Za-z0-9 ._-]", "").trim();
                if (safe.isEmpty() || !safe.endsWith(".ics")) safe = "plan.ics";
                File file = new File(dir, safe);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(ics.getBytes(StandardCharsets.UTF_8));
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                keepInRecents();
                JSObject result = new JSObject();
                Intent view = new Intent(Intent.ACTION_VIEW);
                view.setDataAndType(uri, "text/calendar");
                view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    getActivity().startActivity(view);
                    result.put("opened", "calendar");
                } catch (ActivityNotFoundException none) {
                    Intent share = new Intent(Intent.ACTION_SEND);
                    share.setType("text/calendar");
                    share.putExtra(Intent.EXTRA_STREAM, uri);
                    share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    getActivity().startActivity(Intent.createChooser(share, null));
                    result.put("opened", "share");
                }
                call.resolve(result);
            } catch (IOException | RuntimeException error) {
                call.reject("Could not open the calendar file", error);
            }
        });
    }

    /** One picture (an album photo or a monthly recap) into the phone's share menu. */
    @PluginMethod
    public void sharePicture(PluginCall call) {
        String data = call.getString("data");
        String name = call.getString("name", "photo.jpg");
        if (data == null || data.isEmpty() || data.length() > 12_000_000) {
            call.reject("No picture");
            return;
        }
        String cleaned = name == null ? "" : name.replaceAll("[^A-Za-z0-9 ._-]", "").trim();
        String safe = cleaned.isEmpty() || !cleaned.endsWith(".jpg") ? "photo.jpg" : cleaned;
        // Written off the main thread: a big picture would freeze the screen.
        execute(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "pictures");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("No folder for the picture");
                File file = new File(dir, safe);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(Base64.decode(data, Base64.DEFAULT));
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                getActivity().runOnUiThread(() -> {
                    try {
                        keepInRecents();
                        Intent share = new Intent(Intent.ACTION_SEND);
                        share.setType("image/jpeg");
                        share.putExtra(Intent.EXTRA_STREAM, uri);
                        // The share menu shows the picture only when it is in the clip data too.
                        share.setClipData(ClipData.newRawUri(null, uri));
                        share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        getActivity().startActivity(Intent.createChooser(share, null));
                        call.resolve();
                    } catch (RuntimeException error) {
                        call.reject("Could not share the picture", error);
                    }
                });
            } catch (IOException | RuntimeException error) {
                call.reject("Could not share the picture", error);
            }
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty()) {
            call.reject("A recommendation is required");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType("text/plain");
                share.putExtra(Intent.EXTRA_TEXT, text);
                keepInRecents();
                getActivity().startActivity(Intent.createChooser(share, null));
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Could not open Android sharing", error);
            }
        });
    }
}
