---
name: medical-note-templates
description: Fill or find the Markdown medical study templates in the medical-note-templates repository for residents and physicians. Use when the user requests one of these templates or uses a registered dotphrase such as .cancondition or .candxapproach.
---

# Medical Note Templates

Use the current files in `nabekhan/medical-note-templates`. In a working checkout of that repository, read the local files. Otherwise, fetch files as needed from `https://raw.githubusercontent.com/nabekhan/medical-note-templates/main/`. If the user requests a particular revision, use it for all files. If a required file is unavailable, identify it and ask for its contents.

1. Read `prompt.md`. Resolve dotphrases against its **OpenEvidence Dotflows** table and follow the selected row’s relative template link. `.canaifill` refers to the fill instructions, and `.canaisources` refers to the specialty source directory within them. For a request to find a Dotflow or its link, return the matching entry from the table. For a note request without a named template, use the descriptions in `README.md` to select one. Ask for clarification if the topic or intended template cannot be inferred.
2. Read the selected Markdown template. Apply the `text` code block under **Copy-and-paste prompt** using the topic, province or territory, and other details from the user’s request. Use only the relevant rows of the source directory. The fill instructions and sourcing rules apply by default, so a template dotphrase alone is sufficient.
3. Return the completed Markdown. If the user requests the blank template, return its Markdown as written.
