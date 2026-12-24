package com.example.openfinds2;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Pattern;

/**
 * Reads one public TikTok post page, the way a browser that is not signed in does, for when TikTok refuses our server. It can
 * open nothing but https://www.tiktok.com/@&lt;handle&gt;/video/&lt;id&gt; (or /photo/), sends and keeps no TikTok cookie, and does
 * not try to pass a robot check: that page simply has no caption in it. Plain Java, so it also runs on a computer.
 */
final class TikTokPostPage {
    private static final Pattern HANDLE = Pattern.compile("[A-Za-z0-9._]{1,40}");
    private static final Pattern KIND = Pattern.compile("video|photo");
    private static final Pattern ID = Pattern.compile("\\d{1,25}");
    // The computer version of the page: the one src/lib/phoneTikTok.ts knows how to read.
    private static final String BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    private static final int MAX_BYTES = 3_000_000;
    private static final int STEP_MS = 10_000;
    private static final long TOTAL_MS = 20_000;

    private TikTokPostPage() {}

    /** The page, or an exception when TikTok gives none. Not for the main thread. */
    static String read(String handle, String kind, String id) throws IOException {
        if (handle == null || kind == null || id == null || !HANDLE.matcher(handle).matches() || !KIND.matcher(kind).matches()
                || !ID.matcher(id).matches()) throw new IOException("Not a TikTok post");
        long deadline = System.nanoTime() + TOTAL_MS * 1_000_000;
        NoSocialCookies.install();
        HttpURLConnection connection = (HttpURLConnection) new URL("https://www.tiktok.com/@" + handle + "/" + kind + "/" + id).openConnection();
        try {
            connection.setConnectTimeout(STEP_MS);
            connection.setReadTimeout(STEP_MS);
            // A redirect is another page, never the post.
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", BROWSER);
            connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            connection.setRequestProperty("Accept-Language", "en-AU,en;q=0.9");
            connection.setRequestProperty("Sec-Fetch-Dest", "document");
            connection.setRequestProperty("Sec-Fetch-Mode", "navigate");
            connection.setRequestProperty("Sec-Fetch-Site", "none");
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("TikTok answered " + status);
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    if (out.size() > MAX_BYTES || System.nanoTime() > deadline) throw new IOException("The page is too big or too slow");
                }
                return out.toString("UTF-8");
            }
        } finally {
            connection.disconnect();
        }
    }
}
