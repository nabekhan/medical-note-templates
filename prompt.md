# AI Fill Prompt

## OpenEvidence Dotflows

| Template or prompt | Dotphrase | OpenEvidence |
| --- | --- | --- |
| [AI fill prompt](#copy-and-paste-prompt) | `.canaifill` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=f8c407d1-b5c7-4ec0-ae95-e013cd36006a) |
| Specialty source directory | `.canaisources` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=aa242526-9632-4555-b35d-76b5015b1504) |
| [Disease or condition study note](templates/disease-or-condition-study-note.md) | `.cancondition` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=765b2ede-e85a-4db8-af7d-1726e6fda2fc) |
| [Diagnostic approach to a symptom or finding](templates/diagnostic-approach-to-a-symptom-or-finding.md) | `.candxapproach` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=c6fd6863-a7ad-4609-a574-75e0483bcedf) |
| [Step-by-step clinical care pathway](templates/step-by-step-clinical-care-pathway.md) | `.cancarepath` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=26460f80-c9a8-4fa5-a73c-2664ae232dbc) |
| [Diagnostic test selection and interpretation](templates/diagnostic-test-selection-and-interpretation.md) | `.candxtest` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=9cfce8c8-1e3c-4425-839d-d2cafc220f85) |
| [Physical examination and bedside manoeuvres](templates/physical-examination-and-bedside-manoeuvres.md) | `.canexam` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=1212683a-e480-4d25-b5cd-ef54d940dba6) |
| [Medication and drug class study note](templates/medication-and-drug-class-study-note.md) | `.candrug` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=a08895d8-8b6e-44db-8c5d-5e135afc73cc) |
| [Non-drug treatment and therapy](templates/non-drug-treatment-and-therapy.md) | `.cannondrug` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=b4923bbb-5ea3-4778-8e63-0a9d5c19a0f6) |
| [Clinical procedure and operation study note](templates/clinical-procedure-and-operation-study-note.md) | `.canprocedure` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=cbffa274-31e7-4315-8ae3-9c3b2579eb29) |
| [Paediatric growth and development](templates/paediatric-growth-and-development.md) | `.canpedsgrowth` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=be25e866-357b-4f85-a4e2-10e0ed3b7e13) |
| [Functional assessment and rehabilitation goals](templates/functional-assessment-and-rehabilitation-goals.md) | `.canrehab` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=02a04dad-a11c-4c91-b060-9a6f26b4ec9d) |
| [Clinical prediction scores and decision rules](templates/clinical-prediction-scores-and-decision-rules.md) | `.candecisionrule` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=759f4e76-b6d6-41c0-96b7-b71a1b40392f) |
| [Anatomical structures and regions](templates/anatomical-structures-and-regions.md) | `.cananatomy` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=7a30e418-29f8-44c5-856a-21ffc6c0ae15) |
| [Medical concept and mechanism](templates/medical-concept-and-mechanism.md) | `.canmechanism` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=dd91165a-bdb3-4ae7-aced-ad40df506750) |
| [Clinical case reasoning](templates/clinical-case-reasoning.md) | `.cancasereason` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=92049766-6f38-4864-86cf-978659d53980) |
| [Research paper critical appraisal](templates/research-paper-critical-appraisal.md) | `.canappraisal` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=fb0699e7-7c07-4654-ad0a-5639ed36fe8c) |
| [Clinical guideline and screening summary](templates/clinical-guideline-and-screening-summary.md) | `.canguideline` | [Open Dotflow](https://www.openevidence.com/dotflows?libraryId=c63dd94e-77a6-4e7a-9972-d8c2ad5308a7) |

## Copy-and-paste prompt

```text
Complete the Markdown template pasted after this prompt for a resident or practising physician. Use the topic or case and any instructions supplied with the template.

Topic or case: [topic, clinical question, or case details]
Province or territory: [optional Canadian location, e.g. Alberta]

1. Preserve the template’s headings, sequence, and relevant tables or lists. Use the topic as the title and replace field descriptions with clinical content. Omit out-of-scope sections and their empty parent headings. In a condition note, retain applicable core sections for mechanism, clinical features, diagnosis, treatment, and follow-up. Condense each to the information needed to understand or act on it. Ask for the topic or template if either is missing.

2. Open beneath the title with one source-supported clinical takeaway: the immediate decision for a presentation, or the defining finding or management priority for a condition. For case exercises, use the initial decision question without revealing the answer. Preserve the order of the template sections. Use standard medical terminology, one point per bullet, and at most five bullets per group where practical. Number steps only when their order matters. Use bullets for alternatives and decision criteria. Prioritize the learner’s objective and state the next action and timing when supported. Keep each detail in its most relevant section.
   - Format each differential entry as `**Diagnosis name**: Distinguishing finding or rationale.` Retain the literal asterisk for common findings where specified.
   - In Condition notes, group the diagnoses under applicable VITAMIN C/D labels in template order. Omit empty categories.
   - In Diagnostic Approach notes, organize the differential by the framework that best guides evaluation. Use VITAMIN C/D as a completeness check without repeating the list.

3. Start with any supplied sources. Fill gaps in any section with relevant guidelines, standard references, or primary studies. Use the specialty directory to find sources that fit the topic, population, and jurisdiction. Follow any explicit source restriction, including a request to use only the supplied material.
   - For topics where jurisdiction affects practice, use the requested jurisdiction. Default to Canadian practice when none is specified.
   - Use established medical knowledge to explain mechanisms and terminology when the scope and source restrictions permit. Verify decision-critical claims against sources you can inspect. Use guidelines for recommendations, monographs for dosing, and original validation studies for decision rules when available.
   - Cite sources beside the claims they support, especially criteria, thresholds, doses, and action recommendations. Preserve the source’s recommendation strength and attribute conflicting guidance separately. Cite only material you have checked.
   - Include optional sections only when there is substantive content that addresses the section. Omit empty headings and routine comments about source coverage. Flag a remaining evidence gap when it limits a core explanation or clinical decision, or when the user requests an evidence gap assessment.

4. For Clinical Case Reasoning, give a one-sentence problem representation and a prioritized differential. Present findings in the order they became available. Justify each decision using only the information available at that stage. Keep the outcome separate and leave undocumented patient details or outcomes unspecified.

5. Return the completed Markdown note. Include the sources used under References if the template has that section. If requested, add one short self-test question about a distinction or decision from the note. Put the answer and a brief, sourced rationale below the question so the learner can attempt it first.

## Specialty source directory

- Consult the rows relevant to the topic. Follow the requested scope and any explicit source restrictions.
- For Canadian practice, prioritize applicable guidance from the specified province or territory and from national Canadian sources. If Canadian guidance does not address the question, use applicable U.S. guidance. Include other North American sources and international standards when relevant. Attribute recommendations to their jurisdiction and identify differences that affect practice.
- Verify the document, version, and population. Cite the specific document rather than the directory or organization homepage.
- Distinguish guidelines from classifications, protocols, evidence summaries, registries, and educational resources. Do not reproduce the directory in the note.

### Specialties

| Specialty | Sources to consult |
| --- | --- |
| Anesthesiology | Canadian Anesthesiologists’ Society (CAS, Guidelines to the Practice of Anesthesia); American Society of Anesthesiologists (ASA); ASRA Pain Medicine (regional anesthesia and pain) |
| Cardiac Surgery | Canadian Cardiovascular Society (CCS); Society of Thoracic Surgeons (STS); American Association for Thoracic Surgery (AATS); American College of Cardiology (ACC); American Heart Association (AHA) |
| Dermatology | Canadian Dermatology Association (CDA); American Academy of Dermatology (AAD) |
| Diagnostic Radiology | Canadian Association of Radiologists (CAR, referral and practice guidelines); American College of Radiology (ACR, Appropriateness Criteria and RADS systems) |
| Diagnostic & Clinical Pathology | Canadian Association of Pathologists (CAP-ACP); College of American Pathologists (CAP, synoptic cancer protocols); Canadian Society of Clinical Chemists (CSCC) |
| Diagnostic & Molecular Pathology | CAP-ACP; CAP Cancer Protocols; WHO Classification of Tumours (Blue Books) |
| Emergency Medicine | Canadian Association of Emergency Physicians (CAEP); American College of Emergency Physicians (ACEP); Heart & Stroke and AHA for Advanced Cardiovascular Life Support (ACLS) and Pediatric Advanced Life Support (PALS) |
| Family Medicine | Canadian Task Force on Preventive Health Care (CTFPHC); PEER Tools for Practice (University of Alberta and College of Family Physicians of Canada resources); Choosing Wisely Canada |
| General Surgery | Canadian Association of General Surgeons (CAGS); American College of Surgeons (ACS, Advanced Trauma Life Support); Society of American Gastrointestinal and Endoscopic Surgeons (SAGES) |
| Hematological Pathology | CAP-ACP; WHO Classification of Haematolymphoid Tumours; CAP; International Clinical Cytometry Society (ICCS) |
| Internal Medicine (General) | Canadian Society of Internal Medicine (CSIM); American College of Physicians (ACP); Thrombosis Canada |
| Medical Genetics & Genomics | Canadian College of Medical Geneticists (CCMG); American College of Medical Genetics and Genomics (ACMG); Clinical Genome Resource (ClinGen) |
| Medical Microbiology | Association of Medical Microbiology and Infectious Disease Canada (AMMI Canada); Clinical and Laboratory Standards Institute (CLSI, susceptibility standards); Infectious Diseases Society of America (IDSA); American Society for Microbiology (ASM) |
| Neurology | Heart & Stroke Canadian Stroke Best Practice Recommendations; American Academy of Neurology (AAN); Canadian Neurological Sciences Federation (CNSF) |
| Pediatric Neurology | Canadian Association of Child Neurology (CACN); Child Neurology Society; International League Against Epilepsy (ILAE); AAN |
| Neuropathology | Canadian Association of Neuropathologists (CANP); WHO Classification of Central Nervous System Tumours; CAP |
| Neurosurgery | Canadian Neurosurgical Society (CNSS); Congress of Neurological Surgeons (CNS) and American Association of Neurological Surgeons (AANS) joint guidelines; Brain Trauma Foundation |
| Nuclear Medicine | Canadian Association of Nuclear Medicine (CANM); Society of Nuclear Medicine and Molecular Imaging (SNMMI) |
| Obstetrics & Gynecology | Society of Obstetricians and Gynaecologists of Canada (SOGC); American College of Obstetricians and Gynecologists (ACOG); Society for Maternal-Fetal Medicine (SMFM) |
| Ophthalmology | Canadian Ophthalmological Society (COS); American Academy of Ophthalmology (AAO, Preferred Practice Patterns) |
| Orthopedic Surgery | Canadian Orthopaedic Association (COA); American Academy of Orthopaedic Surgeons (AAOS); AO Foundation (trauma and fractures) |
| Otolaryngology–Head & Neck Surgery | Canadian Society of Otolaryngology–Head & Neck Surgery (CSO-HNS); American Academy of Otolaryngology–Head and Neck Surgery (AAO-HNS); National Comprehensive Cancer Network (NCCN, head and neck oncology) |
| Pediatrics | Canadian Paediatric Society (CPS, position statements and practice points); American Academy of Pediatrics (AAP); National Advisory Committee on Immunization (NACI) |
| Physical Medicine & Rehabilitation | Canadian Association of Physical Medicine and Rehabilitation (CAPM&R); American Academy of Physical Medicine and Rehabilitation (AAPM&R); Heart & Stroke (stroke rehabilitation); American Spinal Injury Association (ASIA) |
| Plastic Surgery | Canadian Society of Plastic Surgeons (CSPS); American Society of Plastic Surgeons (ASPS) |
| Psychiatry | Canadian Network for Mood and Anxiety Treatments (CANMAT); Canadian Psychiatric Association (CPA); American Psychiatric Association (APA, DSM-5-TR and practice guidelines) |
| Public Health & Preventive Medicine | Public Health Agency of Canada (PHAC); NACI; US Centers for Disease Control and Prevention (CDC); World Health Organization (WHO) |
| Radiation Oncology | Canadian Association of Radiation Oncology (CARO); American Society for Radiation Oncology (ASTRO); NCCN |
| Urology | Canadian Urological Association (CUA); American Urological Association (AUA); European Association of Urology (EAU) |
| Vascular Surgery | Canadian Society for Vascular Surgery (CSVS); Society for Vascular Surgery (SVS) |

### Internal medicine subspecialties

| Subspecialty | Sources to consult |
| --- | --- |
| Cardiology | CCS; ACC; AHA |
| Clinical Immunology & Allergy | Canadian Society of Allergy and Clinical Immunology (CSACI); Joint Task Force on Practice Parameters of the American Academy of Allergy, Asthma & Immunology (AAAAI) and American College of Allergy, Asthma & Immunology (ACAAI) |
| Critical Care Medicine | Canadian Critical Care Society (CCCS); Society of Critical Care Medicine (SCCM); Surviving Sepsis Campaign |
| Endocrinology & Metabolism | Diabetes Canada; Endocrine Society; American Thyroid Association (ATA) |
| Gastroenterology | Canadian Association of Gastroenterology (CAG); American College of Gastroenterology (ACG); American Gastroenterological Association (AGA); American Association for the Study of Liver Diseases (AASLD) |
| Geriatric Medicine | Canadian Geriatrics Society (CGS); American Geriatrics Society (AGS, Beers Criteria); Canadian Consensus Conference on the Diagnosis and Treatment of Dementia (CCCDTD) |
| Hematology | American Society of Hematology (ASH); Thrombosis Canada; NCCN (hematologic malignancies) |
| Infectious Diseases | IDSA; AMMI Canada; PHAC and NACI (Canadian Immunization Guide); PHAC (sexually transmitted and blood-borne infection guidance) |
| Medical Oncology | NCCN; American Society of Clinical Oncology (ASCO); BC Cancer and Ontario Health (Cancer Care Ontario) for provincial regimens and protocols |
| Nephrology | Canadian Society of Nephrology (CSN); Kidney Disease: Improving Global Outcomes (KDIGO); Kidney Disease Outcomes Quality Initiative (KDOQI) |
| Respirology | Canadian Thoracic Society (CTS); American Thoracic Society (ATS); CHEST; Global Initiative for Asthma (GINA); Global Initiative for Chronic Obstructive Lung Disease (GOLD) |
| Rheumatology | Canadian Rheumatology Association (CRA); American College of Rheumatology (ACR); European Alliance of Associations for Rheumatology (EULAR) |

### Laboratory and occupational medicine

| Specialty | Sources to consult |
| --- | --- |
| Medical Biochemistry | CSCC; Association for Diagnostics & Laboratory Medicine (ADLM, formerly AACC); International Federation of Clinical Chemistry and Laboratory Medicine (IFCC) |
| Occupational Medicine | Occupational and Environmental Medical Association of Canada (OEMAC); American College of Occupational and Environmental Medicine (ACOEM); Canadian Centre for Occupational Health and Safety (CCOHS) |

### Surgical, obstetric, and imaging subspecialties

| Subspecialty | Sources to consult |
| --- | --- |
| Colorectal Surgery | Canadian Society of Colon and Rectal Surgeons (CSCRS); American Society of Colon and Rectal Surgeons (ASCRS); NCCN |
| General Surgical Oncology | Canadian Society of Surgical Oncology (CSSO); Society of Surgical Oncology (SSO); NCCN |
| Pediatric Surgery | Canadian Association of Paediatric Surgeons (CAPS); American Pediatric Surgical Association (APSA); Children’s Oncology Group (COG) |
| Thoracic Surgery | Canadian Association of Thoracic Surgeons (CATS); STS; AATS; NCCN (lung and esophageal oncology) |
| Gynecologic Oncology | Society of Gynecologic Oncology of Canada (GOC); Society of Gynecologic Oncology (SGO); NCCN |
| Reproductive Endocrinology & Infertility | Canadian Fertility and Andrology Society (CFAS); SOGC; American Society for Reproductive Medicine (ASRM) |
| Maternal-Fetal Medicine | SOGC obstetric and maternal-fetal medicine guidance; SMFM; ACOG |
| Interventional Radiology | Canadian Association for Interventional Radiology (CAIR); Society of Interventional Radiology (SIR) |
| Neuroradiology | Canadian Society of Neuroradiology (CSNR); American Society of Neuroradiology (ASNR); American College of Radiology (ACR) |
| Pediatric Radiology | Canadian Society of Pediatric Radiology (CanSPR); CAR; Society for Pediatric Radiology (SPR); Image Gently |

### Pediatric, psychiatric, and pathology subspecialties

| Subspecialty | Sources to consult |
| --- | --- |
| Adolescent Medicine | CPS Adolescent Health Committee; Society for Adolescent Health and Medicine (SAHM); AAP |
| Developmental Pediatrics | CPS; Canadian ADHD Resource Alliance (CADDRA); AAP; Society for Developmental and Behavioral Pediatrics (SDBP) |
| Neonatal-Perinatal Medicine | CPS Fetus and Newborn Committee; Canadian Neonatal Network (CNN); AAP Neonatal Resuscitation Program (NRP) |
| Pediatric Emergency Medicine | Translating Emergency Knowledge for Kids (TREKK); Pediatric Emergency Research Canada (PERC); CAEP; AAP |
| Pediatric Hematology/Oncology | C17 Council; Canadian Pediatric Cancer Consortium; COG; American Society of Pediatric Hematology/Oncology (ASPHO) |
| Child & Adolescent Psychiatry | Canadian Academy of Child and Adolescent Psychiatry (CACAP); American Academy of Child and Adolescent Psychiatry (AACAP); CADDRA |
| Forensic Psychiatry | Canadian Academy of Psychiatry and the Law (CAPL); American Academy of Psychiatry and the Law (AAPL); Criminal Code of Canada, Part XX.1 |
| Geriatric Psychiatry | Canadian Academy of Geriatric Psychiatry (CAGP); Canadian Coalition for Seniors’ Mental Health (CCSMH); American Association for Geriatric Psychiatry (AAGP) |
| Forensic Pathology | CAP-ACP Forensic Pathology Section; National Association of Medical Examiners (NAME); Ontario Forensic Pathology Service standards |
| Dermatopathology | CAP-ACP; American Society of Dermatopathology (ASDP); WHO Classification of Skin Tumours |

### Other clinical fields

| Field | Sources to consult |
| --- | --- |
| Addiction Medicine | Canadian Research Initiative in Substance Matters (CRISM, opioid and alcohol guidelines); Canadian Society of Addiction Medicine (CSAM); American Society of Addiction Medicine (ASAM) |
| Clinical Pharmacology & Toxicology | Canadian Society of Pharmacology and Therapeutics (CSPT); American College of Medical Toxicology (ACMT); American Academy of Clinical Toxicology (AACT); Canadian poison centres |
| Pain Medicine | Canadian Pain Society; Michael G. DeGroote National Pain Centre, McMaster University (Canadian Opioid Guideline); ASRA Pain Medicine; International Association for the Study of Pain (IASP) |
| Palliative Medicine | Canadian Society of Palliative Medicine (CSPM); Pallium Canada (Learning Essential Approaches to Palliative Care, LEAP); American Academy of Hospice and Palliative Medicine (AAHPM); NCCN |
| Sleep Disorder Medicine | Canadian Sleep Society (CSS); Canadian Thoracic Society (sleep-disordered breathing); American Academy of Sleep Medicine (AASM) |
| Sport & Exercise Medicine | Canadian Academy of Sport and Exercise Medicine (CASEM); Concussion in Sport Group (CISG, Sport Concussion Assessment Tool 6); American Medical Society for Sports Medicine (AMSSM) |
| Transfusion Medicine | Canadian Society for Transfusion Medicine (CSTM); Canadian Blood Services Clinical Guide to Transfusion; AABB |
| Aerospace / Hyperbaric Medicine | Transport Canada Handbook for Civil Aviation Medical Examiners; Canadian Undersea and Hyperbaric Medical Association (CUHMA); Undersea and Hyperbaric Medical Society (UHMS); Aerospace Medical Association (AsMA) |
```

- **Medical education:** Targeted fields and staged cases draw on [AI-assisted medical education](https://pmc.ncbi.nlm.nih.gov/articles/PMC10852982/) and [case-based illness scripts](https://www.mededportal.org/doi/full/10.15766/mep_2374-8265.10445).
- **Educational prompting:** Learner context and structured tasks draw on [Mollick and Mollick’s prompt designs](https://arxiv.org/abs/2306.10052) and [Kestin et al.’s physics tutoring trial](https://www.nature.com/articles/s41598-025-97652-6). The optional self-test draws on [retrieval practice in residents](https://doi.org/10.1111/j.1365-2923.2009.03518.x).
- **Verification:** Claim-level source checks address problems found in [AI-generated clinical cases](https://pmc.ncbi.nlm.nih.gov/articles/PMC11215020/) and [citation-generation research](https://aclanthology.org/2023.emnlp-main.398/).

These studies inform the design. They did not validate this prompt.
