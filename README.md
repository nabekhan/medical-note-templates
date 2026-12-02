# Medical Note Templates

Reusable Markdown notes for medical students and residents. Start with the template that matches what you want to understand or do.

1. **Name the topic and scope.** Give the population or setting when it changes the answer.
2. **Explain the essentials first.** State what it is, why it matters, and what helps distinguish it or decide the next step.
3. **Add detail where it changes understanding or care.** Include thresholds, exceptions, follow-up, and uncertainty when they affect the decision.
4. **Make the note usable on its own.** Use standard medical terminology. Define unfamiliar abbreviations and expand mnemonics where they first appear. Include the essential reasoning in the note. Link references for verification and related notes for depth.

For clinical topics, organize the note around what to know before seeing the patient, what to look for during the encounter, what to decide before it ends, and what to check afterward.

## Clinical topics and decisions

| Template | Use it for |
| --- | --- |
| [Disease or condition study note](templates/disease-or-condition-study-note.md) | A known diagnosis, from cause and mechanism through presentation, workup, and management |
| [Diagnostic approach to a symptom or finding](templates/diagnostic-approach-to-a-symptom-or-finding.md) | A presentation that needs a differential and workup, such as dyspnea or anemia |
| [Step-by-step clinical care pathway](templates/step-by-step-clinical-care-pathway.md) | An ordered plan with entry criteria, reassessment, escalation, or handoff |
| [Diagnostic test selection and interpretation](templates/diagnostic-test-selection-and-interpretation.md) | When to order a lab test, image, tracing, or functional study and how to interpret it |
| [Physical examination and bedside manoeuvres](templates/physical-examination-and-bedside-manoeuvres.md) | How to perform and interpret a regional exam or named manoeuvre |
| [Medication and drug class study note](templates/medication-and-drug-class-study-note.md) | How a drug works, when to choose it, how to prescribe it, and what to monitor |
| [Non-drug treatment and therapy](templates/non-drug-treatment-and-therapy.md) | How psychotherapy, exercise therapy, or nutrition treatment works and is delivered |
| [Clinical procedure and operation study note](templates/clinical-procedure-and-operation-study-note.md) | When and how a bedside procedure or operation is done, including recovery |

## Specialized clinical notes

| Template | Use it for |
| --- | --- |
| [Paediatric growth and development](templates/paediatric-growth-and-development.md) | Growth trajectories, milestones, normal variation, and when to reassess |
| [Functional assessment and rehabilitation goals](templates/functional-assessment-and-rehabilitation-goals.md) | Daily abilities, support needs, and goals for recovery or independence |
| [Clinical prediction scores and decision rules](templates/clinical-prediction-scores-and-decision-rules.md) | A reusable note on a tool such as the Wells score or Ottawa Ankle Rules |

## Foundations, cases, and evidence

| Template | Use it for |
| --- | --- |
| [Anatomical structures and regions](templates/anatomical-structures-and-regions.md) | Where a structure is, what it connects to, and what its location explains |
| [Medical concept and mechanism](templates/medical-concept-and-mechanism.md) | How a process, feedback loop, hormone, or nutrient works |
| [Clinical case reasoning](templates/clinical-case-reasoning.md) | How a case unfolds and why each new finding does or does not change the plan |
| [Research paper critical appraisal](templates/research-paper-critical-appraisal.md) | What a study found, how much to trust it, and where it applies |
| [Clinical guideline and screening summary](templates/clinical-guideline-and-screening-summary.md) | What a guideline recommends, for whom, and when to screen or follow up |

## When formats overlap

| If you are writing about… | Start here |
| --- | --- |
| A known diagnosis, a presenting problem, or an ordered protocol | Use **Disease** for what the condition is, **Diagnostic Approach** for how to work out the cause, and **Care Pathway** for what happens in order. |
| An examination, a diagnostic test, or a prediction rule | Use **Physical Examination** for a bedside technique, **Diagnostic Test** for acquiring or interpreting results, and **Prediction Rules** for a reusable rule with defined inputs. |
| Treatment or recovery | Use **Medication**, **Non-drug Treatment**, or **Procedure** for the intervention itself. Use **Functional Assessment** for abilities, barriers, supports, and rehabilitation goals. |
| A source or learning exercise | Use **Guideline Summary** for recommendations, **Critical Appraisal** for a study, and **Case Reasoning** to practise decisions as findings appear. |

## Design references

The [cross-specialty review](docs/template-review.md) lists the chapters sampled and the curriculum decision for each template.

- [Harrison’s chapter on hypertension](https://accessmedicine.mhmedical.com/content.aspx?bookid=3541&sectionid=294354164) illustrates the depth that belongs in a condition note, from physiology and prevalence through measurement and treatment.
- [Symptom to Diagnosis](https://accessmedicine.mhmedical.com/content.aspx?bookid=2715&sectionid=249057621) informed the diagnostic branches in Approach. [Primary Care Alberta](https://www.primarycarealberta.ca/pathways/about) informed the separate Care Pathway template for applying ordered actions in a specific setting.
- [CURRENT Practice Guidelines in Primary Care](https://accessmedicine.mhmedical.com/content.aspx?bookid=3542&sectionid=291610482) and the [Canadian Task Force’s guideline methods](https://canadiantaskforce.ca/chapter-3-initiating-the-guideline-development-process-for-selected-topics/) informed the screening and prevention prompts in Guideline Summary.

- [StudyVault](https://github.com/ctrlaltwill/StudyVault/tree/main/System/Templates) provided examples of condition and concept notes. Its lecture and workshop outlines helped identify which prompts belonged to session capture.
- [UC San Diego’s illness script handout](https://ucsdim.com/wp-content/uploads/2019/11/clinical-reasoning-curriculum-diagnostic-schema-and-illness-scripts-handout.pdf), [Penn Frameworks](https://www.med.upenn.edu/frameworks/), and [The Clinical Problem Solvers](https://clinicalproblemsolving.com/reasoning-content/) informed the use of presentation-specific groupings in the approach template.
- The [MedEdPORTAL illness script worksheet](https://www.mededportal.org/doi/full/10.15766/mep_2374-8265.10445) and the [SNAPPS case presentation model](https://pubmed.ncbi.nlm.nih.gov/14507619/) informed the case reasoning template.
- The [GenAI Medical Education prompt library](https://github.com/omarzbaba/GenAI-Medical-Education/tree/main/library/pillar-1-learning/prompts) provided examples of comparison by discriminating features and of tracing claims to their sources. The [medical education study on ChatGPT-4](https://pmc.ncbi.nlm.nih.gov/articles/PMC10852982/) tested broad study guides, focused questions, and cases with findings revealed in stages. The authors reported gaps in the broad guides. Case Reasoning uses staged decisions. Condition, Investigation, Medication, and Procedure use comparisons where they help explain a choice.
- [Health Canada’s product monograph guidance](https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/applications-submissions/guidance-documents/product-monograph/guidance-document-product-monograph.html) informed the medication prompts on indication-specific dosing, safety, and counselling. [Stanford’s physical examination benchmarks](https://med.stanford.edu/e4c/benchmarks.html) informed the sequence from exam setup through technique and findings.
- [Critical Appraisal Skills Programme checklists](https://casp-uk.net/casp-tools-checklists/) informed the evidence appraisal template. Use the checklist for the study design when a fuller appraisal is needed.

Browse earlier versions: [original set](https://github.com/nabekhan/medical-note-templates/tree/e5bfabf) or [before the scope cleanup](https://github.com/nabekhan/medical-note-templates/tree/d5fa0a7).
