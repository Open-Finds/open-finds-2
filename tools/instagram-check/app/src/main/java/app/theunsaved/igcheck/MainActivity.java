package app.theunsaved.igcheck;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int pad = (int) (16 * getResources().getDisplayMetrics().density);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(pad, pad, pad, pad);

        TextView label = new TextView(this);
        label.setText("Instagram profile link");
        EditText link = new EditText(this);
        link.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        link.setText("https://www.instagram.com/so.surryhills");
        Button check = new Button(this);
        check.setText("Check");
        TextView result = new TextView(this);
        result.setTextSize(16);
        result.setTextIsSelectable(true);
        result.setPadding(0, pad, 0, pad);
        Button share = new Button(this);
        share.setText("Share result");
        share.setEnabled(false);

        check.setOnClickListener(view -> {
            String url = link.getText().toString();
            check.setEnabled(false);
            share.setEnabled(false);
            result.setText("Checking…");
            new Thread(() -> {
                String text = "1. As a computer\n" + ProfileCheck.check(url, ProfileCheck.COMPUTER)
                    + "\n\n2. As a phone\n" + ProfileCheck.check(url, ProfileCheck.PHONE);
                runOnUiThread(() -> {
                    result.setText(text);
                    check.setEnabled(true);
                    share.setEnabled(true);
                });
            }).start();
        });
        share.setOnClickListener(view -> startActivity(Intent.createChooser(
            new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, result.getText().toString()), "Share result")));

        page.addView(label);
        page.addView(link);
        page.addView(check);
        page.addView(result);
        page.addView(share);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(page);
        setContentView(scroll);
    }
}
