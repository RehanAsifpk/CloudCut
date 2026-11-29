# CloudCut pitch deck (PowerPoint)

## Main deliverable

| File | Description |
|------|-------------|
| **[`CloudCut-Pitch.pptx`](CloudCut-Pitch.pptx)** | **PowerPoint deck** for judges and demos (11 slides, 16:9). |
| [`cloudcut-pitch.md`](cloudcut-pitch.md) | Source — edit this, then regenerate PPTX (see below). |

Optional: [`present.html`](present.html) — browser slideshow if you don’t have PowerPoint installed locally.

## Regenerate PPTX after edits

From the `cloudcut` directory:

```bash
npx --yes @marp-team/marp-cli docs/slides/cloudcut-pitch.md --pptx --allow-local-files -o docs/slides/CloudCut-Pitch.pptx
```

Requires Node/npm (same as the app). Marp also supports PDF/PPTX from [Marp for VS Code](https://marketplace.visualstudio.com/items?itemName=marp-team.marp-vscode).

## Slide outline

1. Title — CloudCut / Agent-A-Thon  
2. Problem  
3. What we built  
4. Eleven agents  
5. Designer feedback loop  
6. 3D campus & session log  
7. Pricing integrity  
8. Runtime architecture (diagram)  
9. Production tuning  
10. Try it / links  
11. Thank you  

## GitHub

Commit **`CloudCut-Pitch.pptx`** so judges can download it from the repo. Preview on GitHub may not open PPTX in-browser; use **Download** or open locally in PowerPoint, Google Slides (upload), or LibreOffice Impress.