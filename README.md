<p align="center"><img src="kepler/site/images/icon.png" width="72" alt=""></p>
<h1 align="center">Kepler</h1>
<p align="center"><strong>Ask several AIs the same research question. Let them challenge each other. Check what they cite.</strong></p>
<p align="center"><strong>Download the latest version</strong><br><a href="https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Mac-arm64.dmg">Mac (M1 or newer)</a> · <a href="https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Windows-x64.exe">Windows</a> · <a href="https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Linux-x64.deb">Linux (Debian, Ubuntu)</a></p>
<p align="center"><a href="https://github.com/KAVentures/Kepler/releases/latest"><img src="https://img.shields.io/github/v/release/KAVentures/Kepler?label=latest%20release" alt="Latest release"></a></p>
<p align="center"><a href="#get-started">Get started</a> · <a href="docs/user/kepler.md">Guide</a> · <a href="#faq">FAQ</a></p>

![Two assistants answer the same question. Kepler flags a claim that says the opposite of its source.](kepler/site/images/discussion.webp)

_Demo answers and papers. Here the first assistant says a benefit lasted 30 days. Its source says the opposite, and Kepler flags it._

Kepler is a free, open source research workspace that works with the Claude, ChatGPT, Gemini and other AI accounts you already have. It runs on your computer and keeps your work in an ordinary folder.

> **Early preview.** Kepler is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code). It is independent of T3 Tools, Inc. and is neither affiliated with nor endorsed by it.

## What you can do

- **Compare answers.** Send one question, with any files, to up to four models. In a follow-up, each one reads what the others said.
- **Check citations.** Kepler compares each cited claim with the passage you saved and flags different numbers, reversed findings and misquotes.
- **Find sources.** Search Crossref and Europe PMC, import from arXiv, PubMed, Zenodo and others, or search your own PDFs.
- **Write and review.** Draft the paper, get reports from several AI reviewers, and answer each one before you sign off.
- **Keep Word and your versions.** `Main.docx` is your main copy. Every version you save is a separate Word file you can go back to.

|                                     Write, with versions                                      |                                            AI reviewer reports                                            |
| :-------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------: |
| ![Manuscript studio with a draft, saved versions and sources](kepler/site/images/studio.webp) | ![Two reviewer reports, one noting a number that differs from its source](kepler/site/images/review.webp) |

## Get started

### Windows, Mac and Linux

1. Download Kepler for [Mac (M1 or newer)](https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Mac-arm64.dmg), [Windows](https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Windows-x64.exe) or [Linux (Debian, Ubuntu)](https://github.com/KAVentures/Kepler/releases/latest/download/Kepler-Linux-x64.deb). These links always give you the latest version. The [release page](https://github.com/KAVentures/Kepler/releases/latest) has notes and checksums.
2. Run the installer, or on a Mac drag Kepler to **Applications**. The apps are not signed yet, so Windows may warn you about an unknown publisher. A Mac blocks Kepler the first time: go to **System Settings → Privacy & Security** and choose **Open Anyway**.

### Intel Mac, or the newest version on any system

Install [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 26.15.1, then run:

```sh
npm install -g pnpm@12.26.0
git clone https://github.com/KAVentures/Kepler.git
cd Kepler
pnpm install --frozen-lockfile
pnpm exec vp run --filter @t3tools/web build
node kepler/chat.mjs
```

Open the private link it prints and keep the terminal running. Next time, run only `node kepler/chat.mjs` in the same folder. After updating, repeat the install and build lines.

### First steps

1. On the first screen, try **Try an example study without an account**. Pick a reply, then open **Citation review** to see how a plausible answer can reverse the results.
2. **Start project** creates a folder under the location shown. To use an existing folder, choose **Use a folder I have**. Choose a folder that contains only material you can share with your assistants.
3. In a new chat, choose **Review my work** to open the manuscript. Choose **Open a file or an earlier version** to import a paper. A Word file keeps its layout. A PDF imports as text. You can edit before connecting an AI.
4. To ask a question, connect one account in **Settings → Providers**. Choose **Codex** for ChatGPT or **Claude Code** for a paid Claude plan. Follow the setup prompts for that provider.
5. Choose **Literature review** to find papers or add a passage. Tick the sources you want to send and finish the question in chat. For more than one assistant, choose **Research together**. Check recipients and content before sending.

The [guide](docs/user/kepler.md) covers every screen.

## FAQ

<details>
<summary><strong>Do I need API keys?</strong></summary>

No. You can sign in with an eligible Claude or ChatGPT plan, and with several other providers. You can also use API keys if you prefer to pay by usage. Kepler is free, but your providers' limits and charges apply. A group question uses every model you select.

</details>

<details>
<summary><strong>Which AIs work with it?</strong></summary>

Claude, ChatGPT (through Codex), Gemini (through Antigravity), Grok, GitHub Copilot and others that T3 Code supports. OpenRouter works too, with [extra setup](docs/user/providers-claude.md#openrouter-and-local-routers).

</details>

<details>
<summary><strong>Is it fully local?</strong></summary>

The app and your files are on your computer, but the AIs are not. Your question, the sources you tick and the files you attach go to every provider you select. Assistants can also read the study folder. Paper searches send your search terms to the catalog you choose. T3 Code's usage reporting is turned off in Kepler.

</details>

<details>
<summary><strong>Can I use it with patient data or other confidential material?</strong></summary>

Not without approval. Anything you share goes to outside AI providers, so follow your institution's rules and your data agreements. Local files are not separately encrypted.

</details>

<details>
<summary><strong>Do the AIs really talk to each other?</strong></summary>

Yes, one round at a time. In a group chat, each follow-up includes everyone's earlier completed answers, so they can disagree or change their minds. You start every round. They never keep going, or spending, in the background.

</details>

<details>
<summary><strong>Can I trust the citation check?</strong></summary>

Use it as a warning light, not proof. It compares wording and numbers with the passage you saved. It can miss an unsupported claim or flag a fair paraphrase, and its checks for reversed findings are built for English. Always read the original source.

</details>

<details>
<summary><strong>Which files can I use?</strong></summary>

You can attach any type to a question, including Word, Excel, CSV, PDF, images, R and Python scripts, and SPSS or Stata data. Some data files need Python or R on your computer before an AI can read them. The manuscript itself can start from Word, PDF, Markdown or plain text.

</details>

<details>
<summary><strong>Can I keep editing in Word?</strong></summary>

Yes. Edit `Main.docx`, and Kepler offers to bring the changes in. It never writes over Word edits it has not seen. Pictures, comments and page layout stay in the Word copy but do not show in Kepler, and a `Main.docx` written by Kepler does not include them.

</details>

<details>
<summary><strong>Does it connect to Google Drive, Microsoft 365 or Zotero?</strong></summary>

You can add any service that offers an MCP server under **Settings → Tools**. There is no one-click list yet, and Google needs [extra setup](docs/user/tools.md). A study folder inside OneDrive or Google Drive syncs like any other folder.

</details>

<details>
<summary><strong>Is there a phone app?</strong></summary>

No. Kepler fits a phone-sized browser window, but there is no Kepler mobile app.

</details>

<details>
<summary><strong>How is it different from T3 Code?</strong></summary>

T3 Code is made for programming. Kepler adds sources and a manuscript beside the chat, several AIs in one conversation and citation checks, and hides most coding controls. Those are still there under **Settings → General → Developer tools**. A daily check looks for new T3 changes, tests them with Kepler and proposes them as an update.

</details>

## Good to know

Kepler is young, and its automated tests use simulated models. Back up your work, treat every AI answer as unverified, and check each source yourself. Found a problem or have an idea? [Open an issue](https://github.com/KAVentures/Kepler/issues).

- [Kepler guide](docs/user/kepler.md)
- [Building, packaging and updating the fork](docs/operations/06_kepler.md)
- [T3 Code documentation](docs/README.md) for the features Kepler inherits

The code is under the [MIT license](LICENSE). See the [third-party notices](docs/user/faq.md#open-source-licenses) and T3's [trademark policy](TRADEMARK.md). Thanks to the T3 Code team for the foundation.
