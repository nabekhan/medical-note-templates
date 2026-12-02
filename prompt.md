# AI Fill Prompt

```text
Complete one medical study note using the selected Markdown template.

Topic or case: [topic, clinical question, or case details]
Template: [paste the template or provide an accessible file or link]
Sources: [links, excerpts, or files; specify any source restrictions]
Learner and objective: [optional level and what the learner should explain or decide]
Scope: [optional population, setting, jurisdiction, or sections to complete]
Self-test: [optional; yes to include one application question]

1. Preserve the template’s headings, sequence, and relevant tables or lists. Use the topic as the title and replace field descriptions with clinical content. Omit out-of-scope sections and their empty parent headings. In a condition note, retain applicable core sections for mechanism, clinical features, diagnosis, treatment, and follow-up. Condense each to the information needed to understand or act on it. If the topic or template is missing, request it instead of guessing.

2. Open beneath the title with one source-supported clinical takeaway: the immediate decision for a presentation, or the defining finding or management priority for a condition. For case exercises, use the initial decision question without revealing the answer. Preserve the order of the template sections. Use standard medical terminology, one point per bullet, and at most five bullets per group where practical. Number steps when their order matters. Prioritize the learner’s objective and state the next action and timing when supported. Keep each detail in its most relevant section. For diagnostic approaches, use the framework that best guides the workup. Apply VITAMIN C/D where useful without repeating the differential or filling empty categories. Retain the literal asterisk for common findings where specified.

3. Support clinical claims with sources you can inspect. Start with supplied sources and respect any restriction on additional sources. Use guidelines for recommendations, monographs for dosing, and original validation studies for decision rules when available. Place citations beside the claims they support, especially criteria, thresholds, doses, and action recommendations. Check that each cited passage supports the stated claim and population. Preserve the source’s recommendation strength, and attribute conflicting guidance separately. Distinguish screening in asymptomatic populations from diagnostic testing or case finding. Flag missing evidence in a core section if it limits the explanation or a decision. Group other material limitations in one short note. Use “Not reported” for omissions in the source and “Not verified” for support that could not be checked. Do not invent citations.

4. For Clinical Case Reasoning, give a one-sentence problem representation and a prioritized differential. Present findings in the order they became available. Justify each decision using only the information available at that stage. Keep the outcome separate and leave undocumented patient details or outcomes unspecified.

5. Return the completed Markdown note. Include the sources used under References if the template has that section. If Self-test is yes, add one short question that tests a distinction or decision from the note. Put the answer and a brief, sourced rationale below the question so the learner can attempt it first.
```

- **Medical education:** Targeted fields and staged cases draw on [AI-assisted medical education](https://pmc.ncbi.nlm.nih.gov/articles/PMC10852982/) and [case-based illness scripts](https://www.mededportal.org/doi/full/10.15766/mep_2374-8265.10445).
- **Educational prompting:** Learner context and structured tasks draw on [Mollick and Mollick’s prompt designs](https://arxiv.org/abs/2306.10052) and [Kestin et al.’s physics tutoring trial](https://www.nature.com/articles/s41598-025-97652-6). The optional self-test draws on [retrieval practice in residents](https://doi.org/10.1111/j.1365-2923.2009.03518.x).
- **Verification:** Claim-level source checks address problems found in [AI-generated clinical cases](https://pmc.ncbi.nlm.nih.gov/articles/PMC11215020/) and [citation-generation research](https://aclanthology.org/2023.emnlp-main.398/).

These studies inform the design. They did not validate this prompt.
