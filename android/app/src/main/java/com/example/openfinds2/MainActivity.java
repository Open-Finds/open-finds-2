package com.example.openfinds2;

import android.content.pm.ApplicationInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(UnsavedSharePlugin.class);
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            // Keep device password-manager suggestions out of the staging WebView.
            getBridge().getWebView().setImportantForAutofill(
                    View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        }
        // Android 15 draws apps behind the keyboard and ignores adjustResize, so pop-ups and text boxes
        // ended up under it (founder phone test, 8 Dec). Shrink the app by the keyboard's height while it
        // is open, so the page (and its pop-ups) fit in the space above it. Other insets pass through.
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            // The whole keyboard height: a small gap above it beats a box hidden under it.
            int bottom = ime.bottom;
            if (view.getPaddingBottom() != bottom) view.setPadding(view.getPaddingLeft(), view.getPaddingTop(), view.getPaddingRight(), bottom);
            return insets;
        });
        // The phone's Back goes back inside the app and only leaves it when there is nothing left to go back to.
        // The app itself is asked first (src/lib/back.ts), so a pop-up or screen that isn't a page closes.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web == null) {
                    leave();
                    return;
                }
                web.evaluateJavascript("window.unsavedBack ? window.unsavedBack(" + web.canGoBack() + ") : false", handled -> {
                    if ("true".equals(handled)) return;
                    if (web.canGoBack()) web.goBack();
                    else leave();
                });
            }

            private void leave() {
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }
}
