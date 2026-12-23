package com.example.openfinds2;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.CookieHandler;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Reads one public Instagram profile page, the way a browser that is not signed in does. Instagram refuses our server these
 * pages but not a phone (founder's test, 23 Dec 2026). It can open nothing but https://www.instagram.com/&lt;handle&gt;/, and no
 * Instagram cookie is ever sent or kept. Plain Java, so it also runs on a computer.
 */
final class InstagramProfilePage {
    private static final Pattern HANDLE = Pattern.compile("[A-Za-z0-9._]{2,30}");
    // The computer version of the page: the one src/lib/phoneProfile.ts knows how to read.
    private static final String BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    private static final int MAX_BYTES = 3_000_000;
    private static final int STEP_MS = 10_000;
    private static final long TOTAL_MS = 20_000;

    private InstagramProfilePage() {}

    /** The page, or an exception when Instagram gives none. Not for the main thread. */
    static String read(String handle) throws IOException {
        if (handle == null || !HANDLE.matcher(handle).matches()) throw new IOException("Not an Instagram handle");
        long deadline = System.nanoTime() + TOTAL_MS * 1_000_000;
        NoInstagramCookies.install();
        HttpURLConnection connection = (HttpURLConnection) new URL("https://www.instagram.com/" + handle + "/").openConnection();
        try {
            connection.setConnectTimeout(STEP_MS);
            connection.setReadTimeout(STEP_MS);
            // A redirect is the sign-in page, never the profile.
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", BROWSER);
            connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            connection.setRequestProperty("Accept-Language", "en-AU,en;q=0.9");
            // Without these Instagram leaves the bio out of the page.
            connection.setRequestProperty("Sec-Fetch-Dest", "document");
            connection.setRequestProperty("Sec-Fetch-Mode", "navigate");
            connection.setRequestProperty("Sec-Fetch-Site", "none");
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("Instagram answered " + status);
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

    /** Capacitor shares the app's web cookies with every connection. This keeps Instagram's out, and passes the rest on. */
    static final class NoInstagramCookies extends CookieHandler {
        private final CookieHandler others;

        private NoInstagramCookies(CookieHandler others) {
            this.others = others;
        }

        static synchronized void install() {
            CookieHandler current = CookieHandler.getDefault();
            if (!(current instanceof NoInstagramCookies)) CookieHandler.setDefault(new NoInstagramCookies(current));
        }

        private boolean skip(URI uri) {
            return others == null || uri == null || "www.instagram.com".equalsIgnoreCase(uri.getHost());
        }

        @Override
        public Map<String, List<String>> get(URI uri, Map<String, List<String>> headers) throws IOException {
            return skip(uri) ? Collections.emptyMap() : others.get(uri, headers);
        }

        @Override
        public void put(URI uri, Map<String, List<String>> headers) throws IOException {
            if (!skip(uri)) others.put(uri, headers);
        }
    }
}
