# 數位健康雙語簡報（HTML）使用說明

## 檔案
- `index.html`：簡報本體（圖片已內嵌，單獨一個檔案就能打開）
- `images/`：放 Codex 生成的插圖（檔名見《插圖提示詞_Codex.md》）
- `audio/`：放 ElevenLabs 配音 mp3（`slide02.mp3` ～ `slide11.mp3`）
- `narration.json`：每頁英文旁白稿（第 1 頁是教師指引，沒有旁白）
- `generate_voice.py`：自動生成全部配音的小程式

> 請把整個資料夾一起保存或複製，`images/` 和 `audio/` 要和 HTML 放在同一層。

## 播放快捷鍵
| 按鍵 | 功能 |
|---|---|
| → / 空白鍵 / ← | 下一頁 / 上一頁 |
| **C** | 顯示 / 隱藏楷體中文 |
| **V** | 自動配音：播完一頁後自動翻頁 |
| **F** | 全螢幕 |

右下角的工具列在滑鼠靜止 3 秒後會自動隱藏。

## 生成 ElevenLabs 配音（只需做一次）
1. 在 ElevenLabs 網站 → Profile → API Keys，建立一個 key
2. 在這個資料夾打開終端機，執行：`python3 generate_voice.py`
3. 依提示貼上 key（畫面不會顯示，也不會被存檔）
4. 完成後 `audio/` 會出現 10 個 mp3，重新打開 index.html、按 V 即可播放

- 換聲音：先執行 `python3 generate_voice.py --list-voices` 查看聲音 ID，再用 `--voice <ID>` 生成
- 只重做某幾頁：`python3 generate_voice.py --only 3 7`
- 模型：Eleven v4（`eleven_v4`），預設自動選你帳號裡的美式女聲（優先 Sarah、Rachel、Jessica 等）
- 聲音更有感情：`--stability 0.3`（越低越生動，越高越穩定）
- 不想用程式：也可以把 `narration.json` 的文字逐頁貼到 ElevenLabs 網站，下載 mp3 後改名為 `slide02.mp3` 等等

還沒有 mp3 的頁面，會自動改用瀏覽器內建的英文語音播放。

## 自動生成（GitHub Actions）
倉庫已設定 `.github/workflows/elevenlabs-voice.yml`：
- 在 GitHub 倉庫 Settings → Secrets and variables → Actions 新增 `ELEVENLABS_API_KEY`（只需一次）
- 之後只要修改並推送任何課程資料夾裡的 `narration.json`，就會自動生成 mp3 並提交
- 也可以在 Actions → Generate ElevenLabs voiceover → Run workflow 手動執行，輸入資料夾（例如 `advisory/digital`）
