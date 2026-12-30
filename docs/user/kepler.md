# Kepler guide

How to use Kepler. For installation and common questions, start with the [README](../../README.md).

## Start

The first time, Kepler asks for a project name, so that your chats, sources and manuscript have a place to be saved. You can use a folder you already have instead, or just chat for now.

After that, Kepler opens in a chat. Type a question, or start with one of three buttons:

- **Literature review** opens your sources beside the chat and prepares the request.
- **Review my work** opens your manuscript beside the chat and prepares a review request.
- **Research together** lets you choose several AIs for the same question.

If you have connected several AIs, each asks who should answer: the AI of this chat alone, or several together. Nothing is sent until you send it. The assistant in a chat can read your study folder.

## Work with several AIs

Choose **Chat** under the message box to change who answers. **Chat** means that the AI of this chat answers on its own. Under **Ask several AIs** you find:

- **Compare**: each AI you tick answers on its own, and you see the answers next to each other.
- **Discuss**: the AIs answer, read each other's answers and answer again.
- **Review**: other AIs look for problems in the last answer, your manuscript or whatever you name.
- **Synthesize**: the AIs answer on their own, and one of them writes one combined answer.

Only the AIs you tick are used. One of them leads: it passes your question on, waits for the answers and writes them up, which uses a bit more of its account. The AI of the chat leads if you ticked it, and otherwise the first one you ticked that has usage left. The button with the model shows who leads. To let another AI lead, choose it there. If you did not tick it yet, that ticks it. The chat then goes on with the AI that led, and you can change it back at any time.

**Suggest models** ticks AIs for you. It picks them from different companies, because they make different mistakes, and starts with the ones your plans cover. For **Review** it prefers AIs from other companies than the one in your chat.

Next to each AI you tick, choose how hard it should think, where it offers levels. Higher levels take longer and use more of your account.

The others work in separate subagents, which you can open to read what each one said. Under your message, **Reviewer activity** shows which of them finished, failed or never started. Each account you ticked is used for that one message. The chat then goes back to **Chat** by itself, and a note beside the button says so. Your ticks are still there for the next time.

To ask the same AIs again and again, turn on **Keep on** beside the button. Every message in that chat then goes to all of them, which uses more of your accounts, until you turn it off or choose **Chat**. Buttons such as **Fix** still ask only the AI of the chat, and the next message goes to all of them again. **Keep on** is off in a new chat and after you restart Kepler. Agreement between AIs is not proof.

The same list has **Literature review**, **Review my work** and **Review my sources**, so you can start them in any chat. What you had already typed stays in the message.

### Go on from an answer

When an answer leads to a next step, the AI can offer up to three buttons under it. Each says what it does and how it would be answered, such as **Discuss** for a point the AIs disagree on. Point at a button to read the message first. **Chat** steps are sent right away. For the others, Kepler first asks which AIs should answer, unless you have already chosen enough. The buttons are the AI's own idea and only appear under the newest answer.

## Write beside the chat

Open **Manuscript** with the **+** in the side panel or from the command palette. It shows your paper as pages, and you type on them as in Word. Every chat in the study shows the same manuscript. It is an ordinary Word file, `Kepler/Main.docx`, so you can also open it in Word and share it. Close it in one place before you edit it in the other.

- **Open a paper you have.** Choose **Open** and pick a Word file. It keeps its figures, tables, comments and tracked changes. If its pictures are too large to save, Kepler makes them smaller and leaves your own file alone. A PDF gives only its text.
- **Or attach it to a message.** A Word, LaTeX, Markdown or text file with the usual parts of a paper is also saved as the manuscript of your study. Kepler asks first if you already have a manuscript, and keeps the old one as a version. It also asks about a PDF, because that is often somebody else's paper. Several papers attached together are never saved as your manuscript.
- **Go back.** Kepler keeps a copy when you start editing and about every 15 minutes while you write. The arrows around **Current version** step through these copies. Looking changes nothing. **Use this version** brings one back and keeps the one you had.
- **Ask about anything on the page.** Highlight text or click a figure, and a small box appears.
- **Decide on suggestions.** What an AI proposes appears as a tracked change, and its remarks as margin comments. **Accept** or **Discard** a change. **Fix** on a comment asks the AI of this chat for a change that settles it, which you then accept or discard. **Close** closes the comment, and **Later** moves it to **Comments saved for later** above the pages. Until you accept a change, it does not count as part of your text.
- **Make room for your pages.** Drag the small line between the suggestions and your pages up to see more of the manuscript, or down to see more suggestions. Double-click it to go back to the usual size.
- **Decide on several at once.** The list above the pages groups open suggestions by the message that led to them, the newest first. Tick the ones you want, or tick a message to choose all of its suggestions. **Accept**, **Discard**, **Fix** and **Close** below the list then act on the ticked ones and leave the rest alone. Without ticks they act on everything open. **Fix** sends all the comments in one message. Suggestions made before version 0.3.26, and those from coauthors, are under **Other suggestions**.
- **Or decide in the chat.** The box of each suggestion in a reply has the same buttons: **Accept**, **Discard** and **Reply** for a change, and **Fix**, **Close** and **Reply** for a comment. **Accept** changes your manuscript even while it is closed. Afterwards the box shows what you decided, also when you decided in the manuscript.
- **Reply to a suggestion.** Press **Reply** on a comment or change to say what you think or what should be different. Reply to as many as you like, then press **Send replies** to send them in one message. A change you replied to leaves your pages, so the AI can suggest a new one. In the chat, **Reply** above a suggestion does the same through the message box: your comments collect there until you send.
- **See what a suggestion rests on.** When an AI suggests a sentence with a citation, the bar above the pages shows the passage of the source it used. Kepler looks the passage up in your saved papers itself. **Open page** takes you to it, so you can read it before you choose **Accept** or **Discard**. Without the PDF you see the saved text or abstract instead. Make the panel full size to see the paper and your manuscript side by side.
- **Ask AI** above the pages has the same choices as the list below the message box.
- **Cite.** Click in the text and choose **Sources → Cite a source**. Kepler writes the citation and the reference list, and rewrites both when you choose another citation style. Is your style not in the list? Choose **Other…** and type its name or what it should look like. The AI of the chat describes the style, and **Use it** applies it after you have seen an example. Check them against your journal's own rules before you submit. **Sources → Sources library** opens all your saved papers.
- **Change the look.** **Layout** has ready-made looks. **Match a paper you like** takes a PDF, a link, or a description in your own words. Kepler can measure the look only from a PDF. For a link or a description, the AI suggests the changes.
- **Let the AI cite.** Ask it to find a source for a sentence. It can use the papers in **Sources** or add new ones. Kepler looks each new paper up in Crossref, adds it to **Sources**, and writes the citation and the reference. If it finds no published record, it warns you, so check that the paper exists.

- **Let the AI add a figure.** Ask for a figure from your data, or attach an image and ask for it to be placed. It appears on the page as a suggestion that you keep or discard.

- **Check your citations.** **Check every citation** is under **Sources** above the pages, and under **Review my sources** in the list below the message box. The AI reads each cited source and says whether it supports your sentence. **Show citations** under the answer lists the result for each source, starting with what needs a decision. Kepler also checks two things itself:
  - **The paper.** It looks each one up in Crossref, arXiv or Zenodo and says whether it exists and whether your title, authors, year and DOI match. **Use the published details** corrects a reference. Books, reports and websites are often missing from these records, so check those yourself. This takes a few seconds for each paper.
  - **The quote.** It looks for the AI's quote in your saved sources and PDFs. Save the PDFs of your papers in **Sources** first, or most quotes cannot be confirmed. **Open page** shows the PDF beside your manuscript, at the page and with the words marked.

  References typed as plain text, as in a Word file you opened, are checked too. The list also names cited sentences the AI skipped, among the first 100 citations. Whether a source really supports your sentence is still the AI's opinion, so read it yourself.

- **Find new sources**, in the same places, looks for papers where a claim needs one.

- **Read without the page layout.** **Read text** shows the words at a comfortable size, without figures or comments. **Edit pages** takes you back.
- **Review and export.** This button opens the review studio in the same panel. Choose reviewers, check what each one receives, then send. **Evidence and data** checks a CSV file for blank cells, repeated rows and repeated IDs on your computer. It changes nothing.
- **Export** a Word file, LaTeX, Markdown or a web page, or print to PDF. Suggestions you have not decided on stay in the Word file as tracked changes and are left out of LaTeX, Markdown and the web page. LaTeX comes as a ZIP with your figures and references, which you can upload to Overleaf. Check equations and complicated tables after any of these.
- **Ask AI for another format…** in the same menu is for everything else, such as slides or the template of a journal. The AI of the chat makes a copy and links to it. Your manuscript stays as it is.

LaTeX manuscripts open as text, not as pages.

Under a reply:

- **Add to manuscript** asks what to do with the text, such as shortening it or putting it in the discussion, and which manuscript it belongs to.
- **Verify sources** compares each citation with the closest sentence in the text you sent with the question, or in your saved source if you sent none. It points out what to check and cannot prove a claim.
- **Ask another AI** prepares a review of the answer by the AIs you choose.

While **Manuscript** is open in a chat, the AI is told where to find the text. If your last edits cannot be saved, the message waits until you have settled that.

## Send sources with a question

Open **Sources** in the side panel to search for papers, index a local PDF or save a passage. Tick the ones to send with your next message. The message lists what went with it, and the ticks clear once it is sent. **Screen papers for a systematic review** opens in the same place.

## Start a project

Choose **Add project**, then **New project** and a name. That makes a plain, empty folder. **Local folder** opens one you already have. Tick **Create a Git repository** if you also want version history for code.

## Research tools

The flask button at the bottom of the sidebar opens the older full-page versions of these tools, and the group chat with citation checks. They use the same study, sources and manuscript, and open on the study of your last chat.

Git, terminal, issue and pull request controls are hidden. Turn them on under **Settings → General → Developer tools**. Hiding them does not restrict what an agent may do.

## Control what you spend

If a selected account charges for each use or sends to a custom address, Kepler asks before it sends anything. In a chat it asks once, and again if you add another such account or reach your limit. It shows what that AI company’s chats from Kepler cost this month and, when it can, what a chat with that model usually costs. You can set a monthly limit for each AI company. Kepler then stops new messages once it is reached, when a message would probably pass it, or if the costs cannot be read.

The limit applies to all studies on this computer, not to one study. Amounts are estimates from list prices. A reply that is already running can pass the limit. When Kepler cannot tell how an account is charged, it says so but does not ask or apply the limit. For a hard limit, set one in your account with the AI company.

If an account reaches its usage limit, Kepler says so on that reply. It never sends your question to another account instead.

## Get a second opinion

In **Research tools**, choose **Get a second opinion** on a finished reply. Kepler prepares a message with that reply, your original question and the source excerpts sent with it. It chooses a model from another company only when a plan you already have covers it. Otherwise you choose. Nothing is sent until you have reviewed the message.

## Connect existing accounts

One account is enough. In **Ask AI**, choose **Set up** next to the account you already have: ChatGPT (Codex), a paid Claude plan (Claude Code) or Google (Antigravity). Setup installs the assistant if it is missing, then opens its own sign-in. If a step fails or you cancel it, choose **Set up** again. Your study stays as it was.

To manage accounts later, open **Settings → Providers**, or click the AI in the message box and choose **Switch account**. For [Codex](providers-codex.md), select sign-in with an eligible ChatGPT account. For [Claude Code](providers-claude.md), choose Claude subscription when offered. Check the active account and how usage will be charged before sending. API credentials and provider console billing are separate choices. Kepler does not pool subscriptions, bypass quotas, or turn arbitrary consumer chat plans into API access.

## Work with a team

1. Choose a study in **Research tools**. **Ask AI** opens your conversations, **Sources** keeps your references, and **Manuscript studio** guides you through drafting, review and export.
2. Select up to four models. **Group chat** sends your question to each in its own supervised chat. Review the recipients, workspace and user message before every send. Look for approvals or errors under **Open chat**. Once every reply has ended, **Combine into one answer** asks one of these models to write a single answer that says where they agree and differ. You see that message before it is sent. The result appears above the separate answers, and your next question shares it with the group. It is a summary, not a vote on who is right.
3. On a follow-up, all selected recipients see the earlier group questions and completed answers, even if a model just joined. They do not see private follow-ups from individual chats unless you include them. Pending replies block review unless you explicitly skip them. Changing the context during review requires a fresh review. Every round is started by you. There is no background model loop.
   Use **Add files** or drop files on the question to send them to every selected model. Any file type can be attached. What an assistant can read depends on its own tools, so data files from SPSS, Stata or R may need Python or R on this computer. Files stay attached for follow-ups until you remove them. The host clears uploads after a day, so add them again for a later round.
4. **Independent answers** starts a round without group history. For **Critique** or **Synthesize**, check the replies to share in Project conversations. **Verify** also requires checked evidence and asks the selected models to assess each claim against it. These actions create separate chats.
5. The 80,000-character limit covers the entire outgoing message. Keep just the latest exchange to shorten an ongoing discussion. **New discussion** clears the local group transcript and keeps the individual chats.

## Where your research is saved

Everything you write lives in a `Kepler` folder inside the study folder, so your normal backups cover it and every browser connected to this host sees the same study.

- `Main.docx` is the main manuscript. Edit it in Word whenever you like. Kepler notices and offers **Bring in Word edits**. It never writes over a Main.docx that changed since Kepler last wrote or read it.
- `Versions/` holds numbered Word copies. **Save version** adds one without touching Main.docx. **Open** returns to an older one and first keeps the draft you had.
- `data/` holds sources, your PDFs and their text, the group discussion, the draft and each review as JSON. Leave these files to Kepler. Each JSON file can hold up to 1 MB.

**Bring in Word edits** reads the text, headings, lists, tables and footnotes of Main.docx, with tracked changes accepted. **Decide one by one** lets you leave out single edits. Pictures, comments and page layout stay in the Word file, which is kept as a version. Unsent questions stay in the browser. A study saved by an earlier version moves into the folder the first time you open it. The old browser copy is left in place, except for PDF text, which leaves the browser once the folder has it.

## Share a study

Choose **Share** next to the study name.

- **Send a copy** downloads a ZIP with your manuscript, also as a Word file, and your source list. Notes, saved passages, the analysis file, the systematic review and your reviews stay out unless you tick them. Source titles are always included. Reviews hold what each reviewer saw, so ticking them also includes the notes, passages and analysis file. Open the ZIP and check it before you send it. A coauthor without Kepler can edit the Word file and send it back. To see their changes before accepting them, import that file in **Draft**. The import also lists their open comments. Tick the box to add the comments to your notes, where **Respond to reviewers** can use them. A coauthor with Kepler can unpack the ZIP into a new, empty folder and open it as a study. The two studies then stay separate, and Kepler does not merge changes from one into the other.
- **Invite to this study only** makes a link for one person. They open it in a browser, without Kepler or an account, and see only the manuscript and its source list. Tick the boxes to let them suggest changes or to include saved passages. They cannot see your notes, analysis file, systematic review or reviews, open other files, run commands or use your AI accounts. Notes you typed into the manuscript text itself are visible.
- **Share this whole computer** opens **Sharing & access**. Turn on **Network access** there, then create a [pairing link](./remote-access.md). You can remove access later. The other person must be on the same network or a private network such as Tailscale. The link is for your whole computer, not one study. With the standard permissions the other person can open your files, run commands and use your AI accounts. Even read-only access can include files outside the study.

A suggestion never changes your manuscript by itself. It appears at the top of **Draft**. Choose **Compare** to see the differences, then **Use this text** or **Dismiss**. Using it replaces the whole title and text, so changes you made in the meantime are replaced too. **Decide one by one** takes only the edits you want. Your text is kept as a version first. Citation numbers are plain text to the other person, who cannot add sources.

A study link works for 30 days, only while Kepler runs on this computer, and only from a place that can reach it: the same network, or a private network such as Tailscale. Turn on **Network access** first. Anyone who has the link can use it until you choose **Remove access**. Without Tailscale HTTPS, the link and text travel unencrypted over your network, so do not use it on public Wi-Fi.

A shared cloud folder or Git repository that contains the study folder also contains your private reviews and notes, so use a copy instead.

## Connectors

Open **Settings → Tools** to add an MCP server for a service such as a reference manager or cloud drive. Every assistant in Kepler can then use it. See [tools](tools.md). Assistants can also read and edit files in the study folder, with your approval.

Treat model responses as untrusted. Shared project files and provider tools can expose material outside the preview. This setup cannot guarantee blinded conditions.

## Collect and check evidence

- **Find papers** sends only the typed search to Crossref or Europe PMC. Look up a DOI, title or topic. Open the publisher record, save an abstract, or bookmark a citation with no abstract. A bookmark cannot be selected as evidence.
- **Search local PDFs** keeps the PDF and the text of every page in the study folder, so they move with your study and any browser connected to this host can use them. Of a PDF over 30 MB only the text is kept. PDFs added before version 0.3.25 have only their text: use **Read the PDF again** to keep the file too. If you publish the study folder, for example on GitHub, check that you may share the PDFs in `Kepler/data/papers`. Search for words together on a page. Expand the paper and save a relevant page as an excerpt. Check the original for multi-column text, table layout, formulas and page numbering. The displayed number is the PDF page position. **Read the PDF again** replaces the saved text, for example after a file was damaged. Encrypted files, files over 64 MB, over 2,000 pages or over 12 million extracted characters are unsupported.
- **Read the scans** appears when a PDF has pages without text. Choose the language of the paper. Kepler reads the words on your computer and does not upload the PDF. The first time downloads about 7 MB of public software (Tesseract). Expect a few seconds per page, longer for a book. Each page shows how sure the reader was, and its excerpt says it was read from a scan. Numbers, tables and small print are often misread, so compare them with the page before you quote them. Handwriting is not supported. A scan that already has some text on the page, such as a download notice, is not offered.
- **Add excerpt** accepts a citation and pasted text. Select excerpts to include them. **Find exact quote** highlights literal text. Sending a page shares extracted text.
- **Citation review** compares the first 100 bracketed source references such as [S1] with the excerpts in the sent message. It shows a nearby claim and the sentence with the most overlapping words. It flags unknown identifiers, weak overlap, missing numbers, quotation mismatches and possible changes of direction or negation. The direction checks target English. This can miss unsupported statements, omit uncited claims and flag correct paraphrases. Verify the source yourself.
- Each source keeps one permanent number, so [S3] means the same source in every round and in the manuscript. A removed source's number is never reused. Discussions from before this change are marked as using earlier numbers. Removing a local excerpt or index leaves sent copies, saved excerpts, earlier transcript content and provider records intact. Browser data is subject to storage quotas and eviction. Keep your own originals.

### Find a saved source

Open **Sources** and search **Saved sources** by title, author, year, DOI, excerpt or permanent number. Try `García 2025` or `[S42]`. Keywords can match different fields. **Find exact quote** checks the saved text only and respects capitalization and punctuation. Clear the other filters to check the whole collection.

Use **Review selected** to see everything checked for your next chat, including sources on other pages. Searching, paging and clearing filters keep those choices. Uncheck any excerpts you want to leave out before reviewing the message.

In **Manuscript studio → Draft**, use **Attach library source** to search the remaining sources. Attaching a reference to a manuscript is separate from selecting it for chat.

### Move a collection between Kepler and a reference manager

1. Export a small collection from Zotero or another reference manager. CSL JSON, RIS and BibTeX all work. Save as UTF-8. Keep the original export.
2. Open **Sources → Import or export references**. Choose a file of up to 5 MB with at most 1,000 records. The preview excludes records without a title. Kepler leaves possible duplicates unchecked when the DOI or normalized title matches. Check editions and versions yourself.
3. Choose **Add selected references**. The resulting study library must fit in 1 MB. Select a smaller batch if necessary. Only records with text can be selected as evidence. Importing alone does not send anything to an AI.
4. To move records back out, use **Export RIS**, **Export BibTeX** or **Export CSL JSON**. The download includes the structured records in the library, including abstracts. It excludes manual excerpts, private notes and PDF files. Check titles, author names, item types and formatting before citing. These basic exports use generic item types. Kepler does not synchronize edits with your reference manager.

The reader accepts ordinary article fields. In BibTeX, accents become normal letters, while formulas and other TeX commands stay as written. A file is refused if a field uses a shorthand it does not define, such as a journal abbreviation. Try CSL JSON if a file fails to load.

### Screen papers for a systematic review

In **Sources**, choose **Screen papers for a systematic review** and enter your name. Export the results of each database search as PubMed, RIS, BibTeX or CSL JSON, then add them with the exact search and its date. Kepler marks records that repeat an earlier one. Check them under **All records**, where you can undo a match or mark one Kepler missed.

By default two people judge every title and abstract, then every full text. Kepler hides the other person's choice until both have decided. That separation is only on screen: anyone who can open the study folder can read the decisions, and Kepler does not check who is typing. **Disagreements** lists papers with different answers. The person who settles one is named in the record. If two people exclude a full text for different reasons, they need to agree on one.

**Study flow** draws a PRISMA 2020 flow diagram from your decisions and marks it as a draft until screening is finished. You can download the diagram as PNG for Word or SVG for editing, download the counts and every decision, and add the included papers to Sources. Kepler counts reports, not studies, and draws the version for a new review of databases and registers. Check it against your journal’s template. No AI takes part in screening.

**Data and bias** lists each paper whose full text you included. Fill in the fields you chose, copy the words that support each entry, and record a judgement and a reason for every domain of RoB 2 (randomized trials) or ROBINS-I (non-randomized studies). Kepler does not suggest judgements. It warns when the overall judgement is milder than the worst domain. If your review needs two people, someone other than the last editor compares each finished form with the paper, and any later edit withdraws that check. This is one form checked by a second person, not two independent extractions. Download everything as one table for your statistics software.

To combine results, open **What to collect** and choose whether the papers report a ratio or a difference. Name one outcome, comparison and time point. Each paper then has a place for its estimate and 95% confidence interval. Kepler combines finished papers and draws a forest plot, with the expected range for a new study. It lists the papers it left out. It uses a random-effects model (REML) with a Hartung-Knapp interval whose variance correction is kept at 1 or more, the same as `rma(method = "REML", test = "adhoc")` in the R package metafor. Kepler takes the precision of each result from its printed interval, so rounding in a paper has a small effect. It does not check for publication bias, run subgroup analyses or combine raw counts. Only combine papers that measure the same thing, and ask a statistician before you publish.

### Move a study to another computer

Close Kepler, copy the whole study folder to the other computer, then pick the copy there with **Use a folder I have**, or with **Add folder** if Kepler already has a study. Your sources, PDFs, screening, manuscript, versions, reviews, script runs and the group discussion with its finished replies come along. Open the study once before you copy it, so the last replies are saved.

These stay behind: the chats themselves, reviewer reports you have not recorded yet, an unsent question, your monthly limit and your AI sign-ins. Connect your accounts again on the new computer. Work in one copy at a time, since Kepler does not merge two copies.

## Manuscript studio

Open a dedicated project folder, then **Research tools → Manuscript studio**. The project is accessible to provider tools. Keep confidential files elsewhere.

1. In **Draft**, import a Word file, searchable PDF, LaTeX project, Markdown or plain text. Review the extracted text before importing. If tracked changes produce different text, choose **Original text** or **With edits accepted** for the whole document, or **Decide one by one**. For PDFs, check any pages listed as missing text. Scanned pages cannot be imported here. Use **Compare with current draft** to check changes to text and citation numbers, and **Decide one by one** there to take only some of them. Replacing nonempty text saves the previous draft under **Versions**. Your attached sources stay in place, so check that citation numbers still refer to the correct papers. The selected file stays unchanged. Pick a structure or paste an example into the outline field, extract its headings and inspect them before replacing a draft. Journal starters and short CONSORT, STROBE and PRISMA prompts are incomplete aids. Check current instructions independently.
2. In **Sources**, search papers or import public metadata from arXiv, Zenodo, Crossref, OpenAlex, Semantic Scholar, PubMed, ORCID or GitHub. Enter the identifier first, even for saved API responses. Some services restrict browser requests or rate-limit users. Zenodo file lists and GitHub commit references identify artifacts without downloading them. Attach saved sources in the studio. Cite them by the number shown next to each one, such as [S1].
3. Pick a workflow and reviewers. Preview exactly what goes to each provider before launching. Swarm uses at least two provider drivers in separate chats. The drivers can still share underlying models, tools and project context. Open each chat for any approval requests. Record completed reports before starting another study.
4. Consolidate and verify in separate supervised stages. Check the original source for each claim. Automatic flags cover up to 100 S markers. Exact quotation matching cannot determine support. Respond to each report, with a source quote if it helps, review the checklist and record a local sign-off. You can edit the draft after a review. The sign-off covers the exact text at that moment, so later edits need a new sign-off but not a new review. This record is editable local data, not a digital signature.
5. Export the private working ZIP regularly. It includes prior drafts and reports. The exact messages stay in their chats. Only send individually reviewed files to journals or archives. The Zenodo plan is local. There are no remote writes. **Check my analysis without running it** summarizes a simple CSV file and asks a model to read the rest.

### Work on a LaTeX manuscript

In **Manuscript studio → Draft**, choose **Import Word, PDF, LaTeX or text** and pick your project as a ZIP, such as the source download from Overleaf. You can also pick the `.tex` and `.bib` files together. Kepler joins the parts into one text and names any part it could not find.

Your LaTeX stays as you wrote it. Only the citation keys change: `\citep[p.~4]{smith2020}` becomes `\citep[p.~4]{[S3]}`, so the citation check and reviewers can follow each citation to its source. Kepler adds the papers you cite to **Sources** and leaves out the rest of the `.bib` file. To cite another source, type its number, such as [S7]. The checks skip commands, comments and equations.

**Equations** draws each formula and lists the ones it could not read. Kepler does not make a PDF, so compile the paper in your usual LaTeX program.

When you finish, open **Export** and choose **Download LaTeX**. Your own citation keys are back in place. If you cited sources that were not in your `.bib` file, also choose **Download added references** and put that file next to the paper. The download is a single `.tex` file, even if your project had several parts. Figures and style files stay in your own project. **Save version** also keeps a `.tex` copy instead of a Word file.

### Run a script in a locked space

To check your own numbers without AI, open **Manuscript studio → Review → Run my script in a locked space**. Add a Python or R script and its data files, then choose **Run script**. The script sees only copies of the files you add, side by side in one folder, so refer to them by file name alone. It cannot open your other files, use the internet or change the originals.

Kepler shows the output, plots and new files, and lists the numbers in your manuscript that do not appear in the output. A match only shows that the script printed the same number after rounding. Check yourself that it is the right result. The study keeps the last 10 runs, each with its output, software versions and a fingerprint of every file. Plots and new files are not kept, so download the ones you need.

Open **Sentences with numbers from this output** and choose **I checked this result** once you have compared a sentence with the output. Kepler remembers the script and data versions you checked it against. If you edit the sentence, or run the script again with other files or other results, the study lists it under **Results to check again**. Kepler notices changed data only when you run the script again.

Nothing needs to be installed. The first run downloads Python or R and the packages your script loads from their public sites (npm, jsDelivr and the R WebAssembly repository). Those sites can see which packages you ask for, but not your script or data. Common packages such as pandas, SciPy, statsmodels, tidyverse packages, lme4 and metafor are available, but not all. Package versions can differ from the ones on your computer, so small differences in results are possible. A run stops after 10 minutes. For other languages, long analyses or missing packages, re-run the analysis on your computer as described below.

### Re-run an analysis

Keep your scripts and data in the study folder and the results in your draft. In **Manuscript studio → Review**, choose **Re-run my analysis with my scripts** and pick one reviewer. It works with any language already installed on your computer, such as Python or R.

The reviewer asks in its chat before it runs a command. Answer its questions there until it gives its final report, then choose **Record completed report**. Kepler saves the report with the commands the app recorded, how each one ended and the end of its output. If no commands were recorded, Kepler says so, and the numbers are only the reviewer’s reading.

The code runs on your computer with access to your other files. Only allow scripts you trust, and back up your data first. The reviewer is told not to change existing files, but Kepler cannot enforce this once you allow a command. A matching number shows that the script gives the same result again, not that the analysis is right.

### Resume a review and inspect evidence

Before anything is sent, **Check before sending** lists each recipient, how that account is charged, the plan limit closest to running out when the provider reports one, and what the message includes. Kepler says so when it cannot tell how an account is charged. It does not estimate a price.

Starting a new review keeps the earlier ones. Open **Review history** in Review or Export to see what is unanswered in each and continue where you stopped. Sign-off always uses the latest review.

**Latest review** shows pending reports and named criticisms for the current study. Select a finding to jump to its report. Resolving one finding leaves the others open.

New review reports list their criticisms separately. Each one keeps a fixed number such as R2.1 (second report, first criticism), with the severity the reviewer gave it and the manuscript text it concerns. **Show in draft** selects that text. Kepler warns you when a quoted passage was never in the manuscript, when you changed it after the review, and when a later reviewer disagrees. Every criticism needs your own response before sign-off. Reviewers agreeing with each other is not evidence. In older reports, or when a list cannot be read, name each criticism yourself.

Reviewers receive a snapshot, so check the change notices before resuming synthesis or verification.

In **Draft → Citation check**, compare each marked statement with the original source. During a review you can choose **Assess this claim**, enter your reason and record a human judgment. An unclear or contradicted assessment blocks local sign-off until you resolve it. An assessment resets checklist progress. An assessment stays while its paragraph, its source and the imported analysis file stay the same, so edits elsewhere keep it. When one of those changes, Kepler shows your earlier judgment and asks you to check again. Any change to the draft resets the sign-off checklist. Reimport a changed CSV or script to compare its contents. Kepler does not monitor the original file on disk.

Only the first 100 recognized citation occurrences receive wording checks. Grouped markers count individually. The manuscript also checks for missing source passages beyond that limit. Besides numbers, wording and causal claims, the check compares group sizes, which group a number belongs to, and the age group or sex studied. **Statements without a citation** lists sentences outside Methods and Results that state a number or an effect but name no source. An unflagged match, a recorded assessment or local sign-off cannot establish scientific validity.

**Numbers only in your abstract** appears when your abstract states a decimal, percentage or group size that the rest of the manuscript does not, allowing for rounding. It needs a heading such as Abstract or Summary, and leaves out the reference list.

The private ZIP contains `evidence-record.json` with citation positions, source keys, matched passages, input revisions and current assessments. `findings.json` lists every criticism with its reviewer, severity and your response. `review-progress.json` summarizes the latest review when present. `history.json` retains reported decisions, earlier assessments and review snapshots. Preserve your originals separately. If you screened papers, `screening.json` and the `screening` folder hold the searches, every decision and the collected data, with reviewers’ names, plus tables that open in a spreadsheet. These files contain private research material.

### Check a saved review ZIP

In **Manuscript studio → Export**, choose **Choose review ZIP**. Kepler reads the archive locally without restoring files or sending them to a model. It compares files with the enclosed checksums, compares the archived draft and review IDs with this study, and compares the latest review contents when the IDs match. Earlier review contents and screening files are checked against the checksums, not compared with the study folder.

Kepler recalculates its simple CSV summary from the archived input. This does not run Python or R, reproduce the full analysis or validate scientific conclusions. To check a transfer, compare the ZIP fingerprint with a copy received separately from a trusted source. The enclosed checksums alone cannot establish authorship.

The checker accepts Kepler exports up to 50 MiB, 10 MiB per file and 50 MiB unpacked. Highly compressed or unsupported archives may be refused. If export stops because a review is unavailable, check the study folder and restore the missing review from your backup before retrying.
