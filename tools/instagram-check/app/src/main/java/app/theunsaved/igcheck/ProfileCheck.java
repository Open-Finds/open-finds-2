package app.theunsaved.igcheck;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads one public Instagram profile page and says what came back. Plain Java, so it also runs on a computer. */
final class ProfileCheck {
    static final String COMPUTER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    static final String PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final int MAX_BYTES = 5_000_000;
    private static final Pattern LINK = Pattern.compile("^https://(?:www\\.)?instagram\\.com/([A-Za-z0-9._]{2,30})/?(?:[?#].*)?$");
    private static final Pattern BIO = Pattern.compile("\"biography\":\"((?:[^\"\\\\]|\\\\.)*+)\"");
    private static final Pattern STREET = Pattern.compile("\\d+[A-Za-z]?(?:-\\d+)? \\p{Lu}[\\p{L}'-]+(?: \\p{Lu}[\\p{L}'-]+)? (?:St|Street|Rd|Road|Ave|Avenue|Lane|Ln|Parade|Place|Highway)\\b[^\\\\\"#]{0,40}");

    private ProfileCheck() {}

    static String check(String link, String userAgent) {
        Matcher profile = LINK.matcher(link.trim());
        if (!profile.matches()) return "That is not an Instagram profile link.";
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL("https://www.instagram.com/" + profile.group(1) + "/").openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("User-Agent", userAgent);
            connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            connection.setRequestProperty("Accept-Language", "en-AU,en;q=0.9");
            connection.setRequestProperty("Sec-Fetch-Dest", "document");
            connection.setRequestProperty("Sec-Fetch-Mode", "navigate");
            connection.setRequestProperty("Sec-Fetch-Site", "none");
            int status = connection.getResponseCode();
            String page = status < 400 ? read(connection.getInputStream()) : "";
            return report(status, connection.getURL().getPath(), page);
        } catch (Exception error) {
            return "FAILED: no page (" + error.getClass().getSimpleName() + ")";
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static String report(int status, String path, String page) {
        Matcher bio = BIO.matcher(page);
        boolean hasBio = bio.find() && !bio.group(1).trim().isEmpty();
        Matcher street = STREET.matcher(page);
        boolean login = path.startsWith("/accounts/login");
        return (hasBio ? "WORKS" : "BLOCKED") + "\nAnswer: " + status + (login ? ", sent to the login page" : "")
            + "\nPage size: " + page.length() / 1024 + " KB"
            + "\nBio: " + (hasBio ? unescape(bio.group(1)) : "not found")
            + "\nAddress: " + (street.find() ? unescape(street.group()) : "not found");
    }

    private static String read(InputStream input) throws java.io.IOException {
        try (InputStream in = input) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n; out.size() < MAX_BYTES && (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        }
    }

    private static String unescape(String json) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c != '\\' || i + 1 >= json.length()) { out.append(c); continue; }
            char next = json.charAt(++i);
            if (next == 'n') out.append(' ');
            else if (next == 'u' && i + 4 < json.length()) { out.append((char) Integer.parseInt(json.substring(i + 1, i + 5), 16)); i += 4; }
            else out.append(next);
        }
        return out.toString();
    }
}
