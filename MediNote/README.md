# MediNote

MediNote drafts study notes in a ChatGPT panel in Obsidian desktop. It reads the prompt and selected template from this repository, cleans up citations, and saves the finished reply as a Markdown note with local images and diagrams.

## Install

1. Copy `medical-note-generator` from this directory into your vault’s `.obsidian/plugins/` folder.
2. Restart Obsidian. In **Settings → Community plugins**, enable **MediNote**. If you’re upgrading from an earlier version, disable the separate **Medical Note Prep** plugin.
3. Run **MediNote → Generate medical note** from the command palette. Enter a topic and choose a template. Sign in to ChatGPT in the panel if prompted. Temporary Chat is on by default. MediNote remembers the locale, template, thinking effort, and Temporary Chat setting for your next draft.

- **Import finished ChatGPT reply** saves the finished reply from the open conversation.
- **Prepare current note** cleans up a note already in your vault.
- **Paste with cleanup** cleans up clipboard content as you paste it into a note.

Imported calculator SVGs show the options and any displayed results from the reply as a static reference.
