# Knowing the keymap, misreading the text

Source of **[ime.zhouyixiaoxiao.com](https://ime.zhouyixiaoxiao.com/)** · [中文版](https://ime.zhouyixiaoxiao.com/zh/)

A research overview and an in-browser converter for *keyboard-state input*: text that reaches a language model before an input method editor (IME) has run. By [Xiaoxiao Zhouyi](https://zhouyixiaoxiao.com/) (周易潇潇), University of Bristol.

## The question

Two kinds of pre-IME text look like the same noisy spelling. They are opposite channels.

| | Wrong keyboard layout | Toneless romanisation |
|---|---|---|
| Example | `ghbdtn`, typed for `привет` on a US layout | `beizi`, for 杯子, 被子 or 辈子 |
| Information | Lossless. Each key maps to one letter, so the text can be recovered exactly. | Lossy. Tone and character choice are gone; without context no decoder beats 1/*m* over *m* homophones. |

The site reports what happens when models read the first kind. They can state the key map and still fail to read the text. It then shows that a small deterministic step placed before the tokeniser restores it.

## What is in the site

- **Converter.** 70 layout pairs, running entirely in the browser. Type as if the wrong layout were active and watch both directions.
- **Main study.** 64,800 preregistered model calls. Reading accuracy falls by 39.5 points on wrong-layout text (95% CI −42.8 to −35.9), and giving the model the full key-by-key table recovers 2.8 of them when reasoning is off.
- **Mechanism.** Tokeniser and representation analyses across 29 languages and 20 distinct physical key maps.
- **Restoration.** A training-free canonicaliser that runs in under a millisecond on a CPU. On wrong-layout queries it brings BGE-M3 Recall@10 from 4.02% back to 94.56% (96.83% on clean text).
- **Proofs and scope.** 44 theorems checked in Lean 4, and a plain statement of what the results do not cover.

Every figure quoted here is taken from [`facts.json`](facts.json), which is the reference; if this README and that file ever disagree, the file is right.

## Layout of this repository

| Path | Contents |
|---|---|
| `index.html`, `zh/` | The research overview, in English and Chinese |
| `pilot/` | Archive of the November 2026 pilot, shown as poster UKAIRS26-89 at UKAIRS 2026 |
| `pitch/` | *AsTyped*, a short talk built on the same results |
| `data/` | The numbers the pages print (`bundle.json`, documented in [`data/SCHEMA.md`](data/SCHEMA.md)), the converter's key maps, and `trace.tsv`, which lists the source and rule behind each value |
| `facts.json`, `llms.txt`, `llms-full.txt` | Machine-readable summaries of the findings |
| `assets/` | Styles, scripts, fonts and the A3 poster PDF |

This repository holds the published site only. The scripts that build `data/bundle.json` from the experiment outputs, which `SCHEMA.md` mentions, are not part of it.

## Running it locally

The site is static and has no build step.

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

## Third-party material

- IBM Plex typefaces, under the licence in [`assets/fonts/IBMPlex-LICENSE.txt`](assets/fonts/IBMPlex-LICENSE.txt).
- Keyboard-layout data, under the notice in [`data/LICENSE-xkeyboard-config.txt`](data/LICENSE-xkeyboard-config.txt).

The text, figures and results are © Xiaoxiao Zhouyi. No open-source licence is attached to them yet; please ask before reusing them beyond quotation with attribution.

## Contact

Questions and corrections: open an issue here, or use the contact details on [zhouyixiaoxiao.com](https://zhouyixiaoxiao.com/).
