# AI Save test run, 1 December 2026 (Instagram only)

Run on the staging backend from a local production build of `feature/ai-save-phase-1` (commit b1b4d3f, the
multi-venue fix included), by Claude in the founder's signed-in staging account. Nothing was saved: every dialog was
closed without tapping Save. Links were entered without `www.` so AI Save did not return an existing save.

"1 tap" = the right venue is offered and one tap saves it. "Auto" = confirmed on Google and ticked or ready to save.

| Case | Post | Expected | Result | Verdict |
| --- | --- | --- | --- | --- |
| 22 | reel/De1g6HmybRC (hashtags only) | 4 waterfalls | Before fix: 1 of 4. After: 4 of 4 offered; Florence Falls and Wooroonooran (as the area) auto, Wallaman Falls 1 tap, Blackdown Falls no address | Much better, not perfect |
| 1 | reel/Df6miWyy-Pd | Daruma Dumplings, Strathfield | Top choice, correct | 1 tap |
| 2 | p/DfyBASbz2Pb | SALTED. Cafe & Bakery, 68 Erskine St | Top choice, correct | 1 tap |
| 3 | reel/DUNwaULjMVC | 120 Pham Van Dong, Go Vap, HCMC | A different restaurant (Phu Nhuan) | Wrong |
| 4 | reel/DewO56GSTXj | Tran Pizza, 215B Nguyen Trai | Correct as "Is this it?"; extra Pizza 4P's flagged "not mentioned" | 1 tap, plus clutter |
| 6 | reel/Dfbjydiswhp | Grilldog, 29 Ngo Duc Ke | Correct | Auto |
| 9 | reel/Dfz8nhdPW0A | (unknown; looks like case 8: Du Chuong Sandwiches, El Cora Birria) | El Cora Birria auto (Sacramento); sandwich shop read as "Du Chuan" and "Duc Huong" | Founder to check |
| 10 | reel/Deli0lYTLpc | Kiddo Coffee, 84-86 Mary St | Correct | Auto |
| K1 | reel/De8D37_xi_H | 5 cafes | 5 of 5 | Auto |
| K2 | reel/DB8akkRPxKO | 5 cafes | 5 of 5 right: 1 auto, 4 by "Is this it?" (only "Sydney" given) | 4 taps |
| K3 | reel/DWnw7g5EcKx | Dee Why Beach, Two Creeks Track, Sphinx Memorial, Blue Gum Loop | 3 of 4 (Blue Gum Loop missed); added Narrabeen Lagoon and Taronga Zoo | Partly right |
| K4 | p/DgNA3YbKaE5 | Kim's Korean Deli | Correct, auto; extras incl. a dish ("injeolmi affogato") | Right, clutter |
| K5 | p/DgRygtHmCLG | Mary's Hot Pizza | Correct | Auto |
| K6 | reel/Df6ookCpgjG | TEA WHITE, 315 Elizabeth St, Melbourne | Saved branch offered first | 1 tap |
| K7 | reel/Df1mVTxPU-U | UrgerBae | Correct, auto; extras: a meat supplier and a bun brand | Right, clutter |
| K8 | p/DfwvlcygxPH | Tuft & Craft | Top choice, correct | 1 tap |
| K9 | reel/Df08uIYy2ql | Pour; Scorch; Doorstep (1 Help St, Chatswood) | Not tested: AI hourly limit | To do |
| K10 | reel/DgRx2h8ROHc | Dulcet Cafe (2 branches) | Not tested: AI hourly limit | To do |
| K11 | reel/DgHHWWJAb6w | Certified Pizza St Marys | Not run | To do |
| K12 | reel/DgE0xL2BRg- | Yee3 World Square | Not run | To do |

## Summary (16 posts tested)
- Right venue found: 14 of 16 (case 3 wrong; case 9 unchecked).
- Saved with no taps: 7. With one tap: 6. More taps: 1 (K2).
- Extra venues that are not in the post or are not venues: 4 posts (4, K3, K4, K7).

## Problems found and fixed in this branch (not yet on staging)
1. A post naming several venues without addresses lost all but the web search's one (waterfalls 1 of 4). Fixed b1b4d3f.
2. When the AI step hit a rate limit, AI Save offered screenshots instead of saying it hit a limit. Fixed 0090dfd.
3. Dishes and product brands were listed as venues. Instruction added in 0090dfd (not yet measured).

## Testing limits met
- Staging allows 20 AI Save attempts per 30 minutes and 40 AI calls per person per hour.
- Running the app in development mode (React StrictMode) runs each search twice at once; the two collide and retry
  until a limit stops them. Use a production build for tests (`vite build` then `vite preview` on 127.0.0.1:5176).
