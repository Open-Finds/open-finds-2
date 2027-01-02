package com.example.openfinds2;

import java.io.IOException;
import java.net.CookieHandler;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Capacitor shares the app's web cookies with every connection. This keeps Instagram's and TikTok's out of the pages the
 * phone reads, and passes the rest on. One handler for both, so installing it twice never stacks.
 */
final class NoSocialCookies extends CookieHandler {
    private static final List<String> HOSTS = Arrays.asList("www.instagram.com", "www.tiktok.com");
    private final CookieHandler others;

    private NoSocialCookies(CookieHandler others) {
        this.others = others;
    }

    static synchronized void install() {
        CookieHandler current = CookieHandler.getDefault();
        if (!(current instanceof NoSocialCookies)) CookieHandler.setDefault(new NoSocialCookies(current));
    }

    private boolean skip(URI uri) {
        return others == null || uri == null || uri.getHost() == null || HOSTS.contains(uri.getHost().toLowerCase(java.util.Locale.ROOT));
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
