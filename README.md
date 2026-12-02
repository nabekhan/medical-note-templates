# Medical Note Templates

[AI fill prompt](prompt.md) - Save water and see if it has already been made: https://github.com/nabekhan/medical-notes-filled

## Codex skill

Install the skill by asking Codex:

```text
$skill-installer install https://github.com/nabekhan/medical-note-templates/tree/main/skills/medical-note-templates
```

Use the same [dotphrases](prompt.md#openevidence-dotflows) to select templates:

```text
$medical-note-templates .cancondition Overt primary hypothyroidism in adults, Alberta
```

The skill reads the current prompt and template from this repository when invoked. It uses the working copy when you run it inside this repository and the published `main` branch elsewhere.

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
