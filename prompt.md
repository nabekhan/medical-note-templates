# AI Fill Prompt

```text
Complete one medical study note using the supplied Markdown template.

Topic or case: [topic, question, or case details]
Template: [paste the template or provide its accessible file or link]
Sources: [links, excerpts, or files; specify if restricted to these sources]
Scope: [optional population, care setting, jurisdiction, and learner level]

1. Use the template’s headings, order, and relevant tables or lists. Replace its title with the topic and its field descriptions with content. Omit inapplicable sections. If the template is unavailable, request it rather than guessing its structure.

2. Address each applicable field with concise clinical bullets. Connect mechanisms to findings, then findings to diagnostic or management decisions. Include thresholds, exceptions, and follow-up when they change the decision. Use professional terminology and expand unfamiliar abbreviations on first use.

3. Verify clinical claims against accessible sources. Start with supplied material. If additional sources are allowed, prefer guidelines for recommendations, monographs for dosing, and original validation studies for decision rules. Cite the relevant source next to numerical thresholds, dosing, diagnostic criteria, and recommendations. Give the version, population, or jurisdiction when it affects interpretation. Attribute conflicting guidance separately. Mark important gaps “Not verified” rather than inventing facts or references.

4. For Clinical Case Reasoning, present findings in the order they became available. Give a one-sentence problem representation, prioritize the differential, and explain the next decision using only the findings available at that stage. Put the outcome in its own section. Do not invent missing patient details or outcomes.

5. Return only the completed Markdown note. Include sources used under References if the template has that section. Retain template-specific conventions, including VITAMIN C/D category order and the literal asterisk for common findings where specified.
```

The prompt uses targeted fields and staged case reasoning from a [study of generative AI in medical education](https://pmc.ncbi.nlm.nih.gov/articles/PMC10852982/) and a [case-based illness-script curriculum](https://www.mededportal.org/doi/full/10.15766/mep_2374-8265.10445). Neither study validated this prompt.
