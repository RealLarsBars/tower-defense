/* Knockout Defense: boss key decoys.
 * 30 plain "work research" pages about facial plastic surgery trends, in eight looks
 * (doc, spreadsheet, slides, article reader, dashboard, notes, wiki, PDF viewer).
 * Each time the boss page opens it shows a different one; Left/Right flips while it is open.
 * All text and numbers are made up and generic: no real journals, sites, brands or people. */
(function () {
  const KD = window.KD = window.KD || {};

  // k = look, t = title, s = subtitle, p = paragraphs, tb = table {h, r}, ch = chart {l, s:[[name, vals]], u, line},
  // b = bullets, q = pull quote, rf = references, kp = KPI tiles [label, value, delta]
  const PAGES = [
    { k: 'doc', t: 'Trends in facial plastic surgery and non-surgical facial procedures', s: 'Working notes · literature skim + survey summaries · draft 3',
      p: ['Demand for facial procedures has kept growing, but the mix keeps shifting away from large surgical changes toward smaller, staged, "maintenance" treatments. Most survey summaries agree on three things: injectables dominate by volume, patients are starting younger, and the surgical procedures that are growing are increasingly framed as refinements rather than transformations [1][3].',
        'Recovery time is the most cited factor in procedure choice, ahead of cost [2]. That lines up with the growth in combined approaches: a minor surgical step plus energy-based skin treatment and neuromodulator follow-ups.'],
      tb: { h: ['Category', 'Share 2019', 'Share 2025', 'Change'], r: [['Neuromodulators', '41%', '44%', '+3'], ['Dermal fillers', '24%', '21%', '−3'], ['Energy-based skin', '14%', '17%', '+3'], ['Blepharoplasty', '7%', '7%', '0'], ['Rhinoplasty', '6%', '5%', '−1'], ['Face / neck lift', '5%', '6%', '+1']] },
      ch: { l: ['Neuromod.', 'Fillers', 'Energy', 'Bleph.', 'Rhino.', 'Lift'], s: [['2019', [41, 24, 14, 7, 6, 5]], ['2025', [44, 21, 17, 7, 5, 6]]], u: '%' },
      b: ['25–34: fastest-growing group for neuromodulators.', '35–54: biggest share of blepharoplasty and combined plans.', '55+: face/neck lift demand up; "doesn\'t look done" is the brief.'],
      rf: ['Annual practice survey summary, facial procedures section. Specialty society report, 2025.', 'Patient priorities in elective facial procedures: a questionnaire study. 2024.', 'Shifts in surgical vs. minimally invasive facial rejuvenation over five years. Retrospective cohort, 2024.'] },

    { k: 'sheet', t: 'Facial procedure volumes by region 2021–2025', s: 'procedure_volumes_v4',
      tb: { h: ['Region', '2021', '2022', '2023', '2024', '2025', 'CAGR'], r: [['North', '18,240', '19,910', '21,050', '22,700', '24,180', '7.3%'], ['South', '22,815', '24,002', '26,380', '27,940', '29,600', '6.7%'], ['East', '15,402', '16,120', '17,560', '18,905', '20,330', '7.2%'], ['West', '26,930', '29,104', '31,220', '33,870', '36,150', '7.6%'], ['Central', '9,870', '10,410', '11,050', '11,920', '12,610', '6.3%'], ['Total', '93,257', '99,546', '107,260', '115,335', '122,870', '7.1%']] },
      ch: { l: ['2021', '2022', '2023', '2024', '2025'], s: [['Total (k)', [93, 100, 107, 115, 123]]], line: true } },

    { k: 'slides', t: 'Blepharoplasty: where demand is coming from', s: 'Team review · slide 4 of 14',
      b: ['Upper-lid procedures up ~6% a year in the 45–60 group', 'Functional (visual field) and cosmetic cases overlap more than coding suggests', 'Patients cite "looking tired on video calls" as the trigger', 'Combined with brow work in roughly 1 in 5 cases'],
      ch: { l: ['<35', '35–44', '45–54', '55–64', '65+'], s: [['Share of cases', [4, 14, 33, 31, 18]]], u: '%' },
      p: ['Speaker notes: lead with the age chart. The 45–64 block is nearly two thirds of volume. Mention that lower-lid cases are flat and mostly revision or combined with fat repositioning.'] },

    { k: 'reader', t: 'Why "undetectable" became the most requested result', s: 'Saved article · 8 min read',
      p: ['Ask surgeons what has changed most in consultations over the past five years and many give the same answer: patients arrive asking for less. Requests are framed around looking rested, refreshed or "like myself on a good day" rather than around a specific feature.',
        'Part of the shift is technical. Deep-plane lifting, preservation rhinoplasty and fat grafting give surgeons ways to move tissue without the tell-tale tension of older techniques. Part of it is cultural: the over-filled look became widely recognisable, and recognisable is exactly what many patients want to avoid.',
        'That has knock-on effects for planning. Staged treatment over months, with a smaller surgical step and maintenance injectables, is now often the default proposal rather than the exception.'],
      q: 'The brief has moved from "change this" to "make it look like nothing changed."',
      ch: { l: ['2019', '2020', '2021', '2022', '2023', '2024', '2025'], s: [['Consults citing "natural result"', [38, 41, 47, 53, 58, 62, 66]]], u: '%', line: true } },

    { k: 'dash', t: 'Aesthetic procedures – quarterly overview', s: 'Q3 2025 · all facial categories',
      kp: [['Total facial procedures', '31,420', '+6.8%'], ['Surgical share', '23.1%', '+0.9 pt'], ['Avg. patient age', '42.6', '−0.8'], ['Repeat patients', '58%', '+2 pt']],
      ch: { l: ['Q4 24', 'Q1 25', 'Q2 25', 'Q3 25'], s: [['Surgical', [6.6, 6.9, 7.0, 7.3]], ['Non-surgical', [22.8, 23.1, 23.6, 24.1]]] },
      tb: { h: ['Procedure', 'Q3 volume', 'QoQ', 'YoY'], r: [['Neuromodulator', '13,880', '+2.1%', '+7.4%'], ['Filler', '6,540', '−1.3%', '−2.2%'], ['Blepharoplasty', '2,190', '+3.8%', '+6.0%'], ['Rhinoplasty', '1,570', '+0.4%', '−1.1%'], ['Face / neck lift', '1,860', '+4.9%', '+9.3%']] } },

    { k: 'notes', t: 'Rhinoplasty – reading notes', s: 'Edited today',
      p: ['Preservation rhinoplasty keeps coming up. Idea: keep the dorsum intact and lower it from below instead of removing the hump and rebuilding. Claimed advantages are a more natural dorsal line and less risk of the open-roof problems. Selection matters a lot: works best on straight noses with a hump.',
        'Revision rates in the papers I skimmed sit in a wide band (5–15%) depending on how revision is defined. Need to separate patient-requested touch-ups from true revisions.'],
      b: ['Check how ethnic rhinoplasty is framed in newer guidelines (preserving identity vs. "standard" ideals)', 'Look for long-term data on dorsal preservation beyond 5 years', 'Compare ultrasonic vs. conventional osteotomy recovery numbers', 'Ask: is the rise in revision cases real or better reporting?'] },

    { k: 'wiki', t: 'Deep-plane facelift', s: 'Research › Facial procedures › Surgical',
      p: ['A deep-plane facelift releases and repositions the deeper layer of facial tissue together with the overlying skin, rather than tightening skin alone or folding the superficial layer. Proponents argue it gives longer-lasting results with less visible tension around the mouth and ears.',
        'Interest has grown sharply over the last few years, helped by before/after content shared online. Recovery is typically described as 2–3 weeks to "social" downtime, similar to or slightly longer than more superficial techniques.'],
      tb: { h: ['', ''], r: [['Typical age', '50–70'], ['Anaesthesia', 'General or sedation'], ['Social downtime', '2–3 weeks'], ['Reported durability', '10+ years (variable)'], ['Often combined with', 'Neck lift, eyelids, fat grafting']] },
      b: ['Main debate: durability vs. superficial techniques, given limited long-term comparative data.', 'Nerve injury risk is the most discussed complication.', 'Training and case volume appear to matter more than technique name.'],
      rf: ['Comparative outcomes of facelift techniques: a narrative review. 2024.', 'Patient-reported outcomes after face and neck lift: systematic review. 2023.'] },

    { k: 'pdf', t: 'Changes in age at first aesthetic facial procedure: a multi-centre survey', s: 'age_first_procedure_survey.pdf',
      p: ['Background: Several practice reports suggest patients are seeking facial aesthetic treatment earlier. We summarised intake questionnaires from participating clinics to estimate how age at first procedure has changed.',
        'Results: Median age at first facial procedure fell from 39 to 34 years over the study period. The decline was driven almost entirely by non-surgical treatments; median age at first surgical procedure was largely unchanged (47 vs. 46).',
        'Conclusion: The patient population entering aesthetic care is younger, but the age at which patients move to surgery appears stable. Counselling at first contact may shape long-term treatment paths.'],
      tb: { h: ['Cohort', 'n', 'Median age, any', 'Median age, surgical'], r: [['2016–2017', '2,410', '39', '47'], ['2018–2019', '2,655', '37', '47'], ['2020–2021', '2,902', '35', '46'], ['2022–2023', '3,318', '34', '46']] },
      rf: ['Intake questionnaire design for aesthetic practices. Methods note, 2022.', 'Age trends in elective cosmetic procedures. Review, 2023.'] },

    { k: 'doc', t: 'Filler fatigue and dissolving requests', s: 'Notes for Thursday · v2',
      p: ['A recurring theme in the more recent material: patients who had repeated filler sessions now asking to dissolve and "start over". Reasons given are migration, puffiness, and a general sense of looking overdone.',
        'This changes surgical planning. Several sources recommend dissolving first, waiting several weeks for tissue to settle, then reassessing before any lift or fat grafting, because residual product can mask the true anatomy.'],
      tb: { h: ['Reason given for dissolving', 'Share of requests'], r: [['Looks overfilled / unnatural', '38%'], ['Migration or lumps', '27%'], ['Before surgery', '19%'], ['Changed mind / cost of upkeep', '11%'], ['Other', '5%']] },
      ch: { l: ['Overfilled', 'Migration', 'Pre-surgery', 'Upkeep', 'Other'], s: [['Share', [38, 27, 19, 11, 5]]], u: '%' },
      b: ['Need a better source on how long to wait between dissolving and surgery.', 'Track whether filler share keeps dropping next year.'],
      rf: ['Managing prior filler in patients presenting for facial surgery. Clinical commentary, 2025.'] },

    { k: 'sheet', t: 'Procedure cost comparison (average fees)', s: 'avg_fees_2025',
      tb: { h: ['Procedure', 'Low', 'Median', 'High', 'Sessions/yr', 'Yearly cost (median)'], r: [['Neuromodulator', '$300', '$520', '$900', '3', '$1,560'], ['Filler (1 syringe)', '$550', '$730', '$1,100', '1.5', '$1,095'], ['Laser resurfacing', '$1,200', '$2,100', '$3,600', '0.5', '$1,050'], ['Upper blepharoplasty', '$3,000', '$4,400', '$7,000', '—', '—'], ['Rhinoplasty', '$5,500', '$8,200', '$14,000', '—', '—'], ['Face / neck lift', '$9,000', '$14,500', '$28,000', '—', '—']] },
      ch: { l: ['Neuromod.', 'Filler', 'Laser'], s: [['Yearly cost ($)', [1560, 1095, 1050]]] } },

    { k: 'slides', t: 'Patient decision drivers', s: 'Team review · slide 7 of 14',
      b: ['Recovery time ranks #1 (cited by 61%)', 'Cost #2 (54%), but financing narrows the gap', 'Surgeon reputation and reviews #3 (49%)', 'Fear of looking "done" #4 (44%)'],
      ch: { l: ['Recovery', 'Cost', 'Reputation', 'Natural look', 'Pain'], s: [['% citing', [61, 54, 49, 44, 31]]], u: '%' },
      p: ['Speaker notes: emphasise that recovery beats cost. That is the main reason staged and minimally invasive plans are winning.'] },

    { k: 'reader', t: 'The rise of the combined treatment plan', s: 'Saved article · 6 min read',
      p: ['Ten years ago a patient might come in for one thing. Today the typical proposal is a plan: a surgical step, energy-based skin treatment a few months later, and a schedule of maintenance injectables.',
        'Clinics like it because it spreads cost and recovery over time and keeps patients returning. Patients like it because each step is small. Critics worry it nudges people toward ongoing treatment they may not have planned for.',
        'What the data shows is that combined plans now make up a large and growing share of surgical consultations, especially for eyelids and lower face.'],
      q: 'Each step is small, which is exactly the point.',
      ch: { l: ['2020', '2021', '2022', '2023', '2024', '2025'], s: [['Surgical consults with a combined plan', [22, 26, 31, 35, 40, 43]]], u: '%', line: true } },

    { k: 'dash', t: 'Consultation funnel – facial surgery', s: 'Rolling 12 months',
      kp: [['Enquiries', '8,912', '+11%'], ['Consultations', '3,744', '+7%'], ['Booked procedures', '1,402', '+5%'], ['Conversion', '37.4%', '−0.7 pt']],
      ch: { l: ['Enquiry', 'Consult', 'Quote', 'Booked'], s: [['Patients (k)', [8.9, 3.7, 2.6, 1.4]]] },
      tb: { h: ['Procedure', 'Consults', 'Booked', 'Conversion'], r: [['Blepharoplasty', '1,120', '486', '43%'], ['Rhinoplasty', '1,010', '322', '32%'], ['Face / neck lift', '894', '351', '39%'], ['Chin / jawline', '720', '243', '34%']] } },

    { k: 'notes', t: 'Men and facial procedures', s: 'Edited yesterday',
      p: ['Male share is still small (roughly 1 in 8 facial procedures) but growing faster than the overall market. Main categories: neuromodulators for forehead lines, upper eyelids, and jawline definition.',
        'Framing is different: "look less tired", "look sharper", professional reasons. Discretion and short downtime matter even more than for women in the surveys.'],
      b: ['Find split of surgical vs. non-surgical for male patients', 'Hair restoration is often bundled in; exclude for this piece', 'Note different dosing and anatomy considerations mentioned in reviews'] },

    { k: 'wiki', t: 'Neuromodulators (cosmetic use)', s: 'Research › Facial procedures › Non-surgical',
      p: ['Neuromodulators temporarily relax targeted facial muscles to soften dynamic lines, most often between the brows, on the forehead and around the eyes. They remain the single most common facial aesthetic procedure by volume.',
        'Recent trends include lower "baby" doses for a lighter effect, earlier first treatments (late 20s), and use for jaw slimming and neck bands alongside classic upper-face areas.'],
      tb: { h: ['', ''], r: [['Onset', '3–7 days'], ['Duration', '3–4 months typical'], ['Most treated area', 'Glabella (between brows)'], ['Fastest-growing group', '25–34']] },
      b: ['Main question in the literature: long-term effects of starting younger.', 'Patient satisfaction stays high, but expectations of a "natural" look drive dose choices.'],
      rf: ['Trends in cosmetic neuromodulator use by age: survey analysis. 2025.'] },

    { k: 'pdf', t: 'Social media exposure and interest in facial procedures: a cross-sectional study', s: 'social_media_facial_interest.pdf',
      p: ['Background: Online images and filters are often blamed for rising interest in facial procedures, but measured effects vary.',
        'Results: Respondents reporting more than two hours of daily image-based social media were more likely to report having considered a facial procedure (46% vs. 29%). The association was strongest for lips, nose and jawline, and weakest for eyelids and lifts.',
        'Conclusion: Exposure is associated with interest in features commonly altered by filters. Causality cannot be established from this design.'],
      tb: { h: ['Daily use', 'n', 'Considered procedure', 'Had procedure'], r: [['< 30 min', '612', '24%', '6%'], ['30 min – 2 h', '1,104', '31%', '8%'], ['> 2 h', '885', '46%', '11%']] },
      rf: ['Filters, self-image and aesthetic intent: a review. 2024.'] },

    { k: 'doc', t: 'Jawline and chin: "profile balancing"', s: 'Working notes · draft 1',
      p: ['Chin and jawline work is a small category but one of the fastest growing. The language has shifted toward "profile balancing", often combined with rhinoplasty, because a weak chin can make the nose look larger.',
        'Options span implants, sliding genioplasty, fat grafting and fillers. Non-surgical options dominate first treatments; implants and genioplasty are more common in combined surgical plans.'],
      tb: { h: ['Approach', 'Share of chin/jaw cases', 'Typical downtime'], r: [['Filler', '52%', '1–3 days'], ['Implant', '24%', '1–2 weeks'], ['Fat grafting', '14%', '1–2 weeks'], ['Sliding genioplasty', '10%', '2–3 weeks']] },
      ch: { l: ['Filler', 'Implant', 'Fat', 'Genioplasty'], s: [['Share', [52, 24, 14, 10]]], u: '%' },
      b: ['Check how often chin work is combined with rhinoplasty (~30%?).', 'Find patient satisfaction data for implants vs. genioplasty.'],
      rf: ['Chin augmentation techniques: comparative review. 2024.'] },

    { k: 'sheet', t: 'Survey responses – reasons for considering a procedure', s: 'survey_q7_coded',
      tb: { h: ['Reason (coded)', '18–34', '35–54', '55+', 'All', 'Rank'], r: [['Look less tired', '31%', '52%', '58%', '46%', '1'], ['Specific feature', '48%', '29%', '17%', '33%', '2'], ['Confidence', '41%', '33%', '27%', '34%', '3'], ['Work / career', '12%', '24%', '15%', '18%', '4'], ['Life event', '9%', '14%', '19%', '13%', '5'], ['Partner / family', '6%', '5%', '4%', '5%', '6']] },
      ch: { l: ['Tired', 'Feature', 'Confidence', 'Work', 'Life event'], s: [['All ages', [46, 33, 34, 18, 13]]], u: '%' } },

    { k: 'slides', t: 'Energy-based skin treatments', s: 'Team review · slide 9 of 14',
      b: ['Fastest-growing non-injectable category (+3 pts of share since 2019)', 'Increasingly sold as part of a surgical plan', 'Radiofrequency microneedling overtaking older laser types in volume', 'Downtime: 1–7 days depending on depth'],
      ch: { l: ['2021', '2022', '2023', '2024', '2025'], s: [['Laser', [8.1, 8.3, 8.4, 8.6, 8.8]], ['RF / microneedling', [4.2, 5.0, 6.1, 7.2, 8.3]]] },
      p: ['Speaker notes: RF microneedling likely passes laser next year. Point out the combined-plan angle.'] },

    { k: 'reader', t: 'Revision rhinoplasty is getting more attention', s: 'Saved article · 7 min read',
      p: ['Rhinoplasty volume has been roughly flat for several years, but the share of revision cases is rising. Some of that may simply be better tracking; some reflects a larger pool of patients who had surgery a decade ago.',
        'Revision cases are more complex, often require cartilage grafts from the ear or rib, and carry longer recovery. Surgeons describe a growing emphasis on function as well as appearance, especially breathing.',
        'For patients, the takeaway in most sources is the same: choose for experience in the specific procedure, and expect a long final result, as swelling can take a year to settle.'],
      q: 'Swelling can take a full year to settle, which makes early judgement unreliable.',
      ch: { l: ['2019', '2020', '2021', '2022', '2023', '2024', '2025'], s: [['Revision share of rhinoplasty', [9, 10, 10, 11, 12, 13, 14]]], u: '%', line: true } },

    { k: 'dash', t: 'Patient satisfaction tracker', s: 'Post-procedure surveys · 6 and 12 months',
      kp: [['Responses', '4,206', '+9%'], ['Satisfied at 12 mo', '87%', '+1 pt'], ['Would repeat', '79%', '0 pt'], ['Revision requested', '4.1%', '−0.3 pt']],
      ch: { l: ['Bleph.', 'Lift', 'Rhino.', 'Chin', 'Filler', 'Neuromod.'], s: [['6 mo', [90, 88, 81, 84, 78, 86]], ['12 mo', [91, 90, 84, 85, 72, 85]]], u: '%' },
      tb: { h: ['Procedure', '6 mo', '12 mo', 'Change'], r: [['Blepharoplasty', '90%', '91%', '+1'], ['Face / neck lift', '88%', '90%', '+2'], ['Rhinoplasty', '81%', '84%', '+3'], ['Filler', '78%', '72%', '−6']] } },

    { k: 'notes', t: 'Questions for next week', s: 'Edited 2 days ago',
      p: ['Pulling together loose ends from the reading so far. The overall story is solid (smaller, staged, natural), but a few numbers rely on single sources.'],
      b: ['Do we have two independent sources for the 44% neuromodulator share?', 'Is the deep-plane trend backed by outcome data or mostly by online content?', 'Age at first procedure: any data outside the multi-centre survey?', 'Find something on regional differences in procedure mix', 'Add a short section on safety and complication rates', 'Ask whether to include hair restoration or keep strictly facial'] },

    { k: 'wiki', t: 'Fat grafting (facial)', s: 'Research › Facial procedures › Surgical',
      p: ['Fat grafting moves a patient\'s own fat, usually from the abdomen or thighs, to restore volume in the face. It is often used during lifts or as a more permanent alternative to fillers.',
        'Its popularity has grown with the move toward natural results. The main drawback is variable retention, since a proportion of grafted fat does not survive, so touch-ups are common.'],
      tb: { h: ['', ''], r: [['Common areas', 'Cheeks, under-eye, temples, lips'], ['Retention', 'Roughly 40–70% (variable)'], ['Downtime', '1–2 weeks swelling'], ['Often combined with', 'Face lift, blepharoplasty']] },
      b: ['Processing technique (nanofat, microfat) is an active area.', 'Patients like that it is "their own tissue".'],
      rf: ['Facial fat grafting: techniques and retention, a review. 2024.'] },

    { k: 'pdf', t: 'Downtime expectations versus reported recovery after facial surgery', s: 'downtime_expectations.pdf',
      p: ['Background: Patients consistently rank downtime as a key factor, but expectations may not match experience.',
        'Results: Across procedures, patients expected a median of 7 days of social downtime and reported 12. The gap was largest for face and neck lifts (expected 10, reported 18 days) and smallest for upper blepharoplasty (5 vs. 7).',
        'Conclusion: Better pre-operative counselling on realistic recovery may improve satisfaction.'],
      tb: { h: ['Procedure', 'Expected (days)', 'Reported (days)', 'Gap'], r: [['Upper blepharoplasty', '5', '7', '+2'], ['Rhinoplasty', '9', '14', '+5'], ['Face / neck lift', '10', '18', '+8'], ['Chin implant', '6', '9', '+3']] },
      rf: ['Recovery counselling in elective surgery. Review, 2023.'] },

    { k: 'doc', t: 'Lip procedures: trend reversal?', s: 'Working notes · draft 2',
      p: ['Lip filler was the headline trend of the late 2010s. More recent numbers suggest volume has plateaued and the average amount per session has dropped, with "lip flips" (small neuromodulator doses) and subtle hydration treatments gaining.',
        'Surgical lip lifts are a small but growing niche, mostly for older patients where the distance between nose and lip has lengthened with age.'],
      tb: { h: ['Treatment', '2021 share', '2025 share'], r: [['Lip filler (≥1 ml)', '46%', '31%'], ['Lip filler (<1 ml)', '30%', '36%'], ['Lip flip (neuromodulator)', '15%', '21%'], ['Surgical lip lift', '9%', '12%']] },
      ch: { l: ['Filler ≥1ml', 'Filler <1ml', 'Lip flip', 'Lip lift'], s: [['2021', [46, 30, 15, 9]], ['2025', [31, 36, 21, 12]]], u: '%' },
      b: ['Confirm lip lift numbers with a second source.', 'Mention dissolving trend link (see filler fatigue notes).'] },

    { k: 'sheet', t: 'Complication rates by procedure (literature summary)', s: 'complications_lit_review',
      tb: { h: ['Procedure', 'Studies', 'Patients', 'Minor', 'Major', 'Revision'], r: [['Upper blepharoplasty', '14', '6,820', '6.2%', '0.4%', '2.1%'], ['Rhinoplasty', '19', '9,410', '8.8%', '0.9%', '9.5%'], ['Face / neck lift', '16', '7,305', '9.7%', '1.6%', '3.8%'], ['Chin implant', '8', '2,140', '5.4%', '1.1%', '4.2%'], ['Fat grafting', '11', '3,560', '12.3%', '0.5%', '14.0%']] },
      ch: { l: ['Bleph.', 'Rhino.', 'Lift', 'Chin', 'Fat'], s: [['Revision %', [2.1, 9.5, 3.8, 4.2, 14.0]]] } },

    { k: 'slides', t: 'Summary and next steps', s: 'Team review · slide 14 of 14',
      b: ['Shift to smaller, staged, combined plans is consistent across sources', 'Younger entry, but surgery age stable', 'Natural-result framing is changing procedure choice', 'Gaps: long-term outcomes, regional data, male patients'],
      ch: { l: ['Non-surgical', 'Surgical', 'Combined'], s: [['Share of plans', [58, 19, 23]]], u: '%' },
      p: ['Speaker notes: close on the data gaps and ask for a decision on scope (include hair restoration or not).'] },

    { k: 'reader', t: 'Under-eye treatments: fillers, fat or surgery?', s: 'Saved article · 5 min read',
      p: ['The under-eye area is one of the most requested and most debated. Hollows and dark circles have several causes (volume loss, fat bulging, pigment, thin skin), and the right treatment depends on which one dominates.',
        'Filler in the tear trough became popular but is also a common source of dissolving requests, as the thin skin there shows swelling and product easily. Lower-lid blepharoplasty with fat repositioning is increasingly recommended for patients with bulging fat.',
        'Several sources suggest a simple rule of thumb: volume loss alone may suit non-surgical options; bags usually need surgery.'],
      q: 'Hollows and bags look similar on camera but need very different treatments.',
      ch: { l: ['Filler', 'Lower bleph.', 'Fat grafting', 'Skin only'], s: [['Share of under-eye cases', [44, 28, 16, 12]]], u: '%' } },

    { k: 'dash', t: 'Age group breakdown – facial procedures', s: '2025 year to date',
      kp: [['Under 35', '27%', '+3 pt'], ['35–54', '46%', '−1 pt'], ['55+', '27%', '−2 pt'], ['Median age', '43', '−1']],
      ch: { l: ['<25', '25–34', '35–44', '45–54', '55–64', '65+'], s: [['Non-surgical', [5, 22, 25, 22, 16, 10]], ['Surgical', [2, 8, 17, 29, 27, 17]]], u: '%' },
      tb: { h: ['Age group', 'Top procedure', 'Second', 'Surgical share'], r: [['25–34', 'Neuromodulator', 'Lip filler', '9%'], ['35–44', 'Neuromodulator', 'Filler', '17%'], ['45–54', 'Neuromodulator', 'Blepharoplasty', '28%'], ['55–64', 'Blepharoplasty', 'Face lift', '39%']] } },

    { k: 'pdf', t: 'Regional variation in facial aesthetic procedure mix', s: 'regional_variation_mix.pdf',
      p: ['Background: Most published figures are national totals, masking regional differences in what patients choose.',
        'Results: Urban regions showed a higher share of non-surgical treatments (78% vs. 69%), while surgical procedures, particularly face lifts, made up a larger share in regions with older populations. Rhinoplasty share was highest in regions with younger median age.',
        'Conclusion: Local demographics explain most of the variation; access and price explain some of the remainder.'],
      tb: { h: ['Region type', 'Non-surgical', 'Surgical', 'Top surgical'], r: [['Large urban', '78%', '22%', 'Blepharoplasty'], ['Suburban', '73%', '27%', 'Blepharoplasty'], ['Rural / older', '69%', '31%', 'Face / neck lift'], ['University towns', '80%', '20%', 'Rhinoplasty']] },
      rf: ['Demographics and elective procedure choice. Analysis, 2024.'] }
  ];

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COLORS = ['#9aa0a6', '#1a73e8', '#188038', '#e37400'];

  function chart(c, w, h) {
    if (!c) return '';
    w = w || 560; h = h || 220;
    const L = 44, R = 10, T = 26, B = 30, pw = w - L - R, ph = h - T - B;
    const all = [].concat.apply([], c.s.map((x) => x[1]));
    const max = Math.max.apply(null, all) || 1, mag = Math.pow(10, Math.floor(Math.log10(max / 4)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st * 4 >= max);
    const top = step * 4;
    const y = (v) => T + ph - (v / top) * ph;
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const v = step * i, yy = y(v);
      g += '<line x1="' + L + '" y1="' + yy + '" x2="' + (w - R) + '" y2="' + yy + '" stroke="' + (i ? '#f1f3f4' : '#dadce0') + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + (+(v.toFixed(1))) + '</text>';
    }
    const n = c.l.length, slot = pw / n;
    c.l.forEach((lab, i) => { g += '<text x="' + (L + slot * (i + 0.5)) + '" y="' + (h - 10) + '" text-anchor="middle" fill="#3c4043">' + esc(lab) + '</text>'; });
    const ns = c.s.length;
    c.s.forEach((ser, si) => {
      const col = COLORS[ns === 1 ? 1 : si % COLORS.length];
      if (c.line) {
        g += '<polyline fill="none" stroke="' + col + '" stroke-width="2" points="' + ser[1].map((v, i) => (L + slot * (i + 0.5)) + ',' + y(v)).join(' ') + '"/>';
        ser[1].forEach((v, i) => { g += '<circle cx="' + (L + slot * (i + 0.5)) + '" cy="' + y(v) + '" r="3" fill="' + col + '"/>'; });
      } else {
        const bw = Math.min(26, (slot * 0.7) / ns);
        ser[1].forEach((v, i) => { g += '<rect x="' + (L + slot * (i + 0.5) - (bw * ns) / 2 + bw * si) + '" y="' + y(v) + '" width="' + (bw - 2) + '" height="' + (T + ph - y(v)) + '" fill="' + col + '"/>'; });
      }
      g += '<rect x="' + (L + si * 150) + '" y="4" width="10" height="10" fill="' + col + '"/><text x="' + (L + 14 + si * 150) + '" y="13" fill="#3c4043">' + esc(ser[0]) + '</text>';
    });
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" font-size="11" fill="#5f6368">' + g + '</svg>';
  }
  function table(tb, cls) {
    if (!tb) return '';
    const head = tb.h.some((x) => x) ? '<thead><tr>' + tb.h.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr></thead>' : '';
    return '<table class="bk-tbl ' + (cls || '') + '">' + head + '<tbody>' + tb.r.map((r) => '<tr>' + r.map((x) => {
      const s = String(x), c = /^\+\d/.test(s) ? ' class="up"' : /^[−-]\d/.test(s) ? ' class="dn"' : '';
      return '<td' + c + '>' + esc(s) + '</td>';
    }).join('') + '</tr>').join('') + '</tbody></table>';
  }
  const paras = (p) => (p || []).map((x) => '<p>' + esc(x) + '</p>').join('');
  const list = (b, tag) => b ? '<' + (tag || 'ul') + '>' + b.map((x) => '<li>' + esc(x) + '</li>').join('') + '</' + (tag || 'ul') + '>' : '';
  const refs = (rf) => rf ? '<h2>References</h2><ol class="bk-refs">' + rf.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>' : '';
  const fig = (c, n) => c ? '<div class="bk-fig">' + chart(c) + '<div class="bk-cap">Fig. ' + (n || 1) + '. ' + esc(c.s.map((x) => x[0]).join(' vs. ')) + (c.u ? ' (' + c.u + ')' : '') + '.</div></div>' : '';
  const others = (cur) => PAGES.filter((x) => x !== cur);

  const LOOKS = {
    doc(d) {
      const heads = ['Summary'].concat(d.tb ? ['Data'] : [], d.b ? ['Notes'] : [], d.rf ? ['References'] : []);
      return '<div class="bk-bar"><span class="bk-doc">' + esc(d.t) + '</span><span class="bk-meta">Last edited ' + (2 + (d.t.length % 9)) + ' min ago · Saved</span></div>' +
        '<div class="bk-wrap"><nav class="bk-toc"><div class="bk-toc-h">Outline</div>' + heads.map((x, i) => '<a>' + (i + 1) + '. ' + x + '</a>').join('') + '</nav>' +
        '<article class="bk-page"><h1>' + esc(d.t) + '</h1><p class="bk-sub">' + esc(d.s) + '</p><h2>1. Summary</h2>' + paras(d.p) +
        (d.tb ? '<h2>2. Data</h2>' + table(d.tb) + fig(d.ch) : '') + (d.b ? '<h2>3. Notes</h2>' + list(d.b) : '') + refs(d.rf) + '</article></div>';
    },
    sheet(d) {
      const cols = d.tb.h.length, letters = 'ABCDEFGHIJ'.slice(0, cols + 3).split('');
      const rows = [d.tb.h].concat(d.tb.r);
      let grid = '<tr><th class="rn"></th>' + letters.map((l) => '<th>' + l + '</th>').join('') + '</tr>';
      for (let i = 0; i < 24; i++) {
        const r = rows[i] || [];
        grid += '<tr><th class="rn">' + (i + 1) + '</th>' + letters.map((_, j) => '<td' + (i === 0 && r[j] ? ' class="hd"' : (j > 0 && r[j] ? ' class="num"' : '')) + '>' + esc(r[j] || '') + '</td>').join('') + '</tr>';
      }
      return '<div class="bk-bar"><span class="bk-doc">' + esc(d.s) + '.xlsx</span><span class="bk-meta">Saved</span></div>' +
        '<div class="bk-menu">File&nbsp;&nbsp; Edit&nbsp;&nbsp; View&nbsp;&nbsp; Insert&nbsp;&nbsp; Format&nbsp;&nbsp; Data&nbsp;&nbsp; Tools</div>' +
        '<div class="bk-fx"><span>B' + (d.tb.r.length + 1) + '</span><i>fx</i>' + esc(d.tb.r[d.tb.r.length - 1][1]) + '</div>' +
        '<div class="bk-sheet"><table class="bk-grid">' + grid + '</table>' +
        (d.ch ? '<div class="bk-float"><div class="bk-ft">' + esc(d.t) + '</div>' + chart(d.ch, 440, 220) + '</div>' : '') + '</div>' +
        '<div class="bk-tabs"><b>' + esc(d.t.split(' ')[0]) + '</b><span>Raw</span><span>Notes</span><span>+</span></div>';
    },
    slides(d) {
      const thumbs = ['Title', 'Scope', 'Method', d.t, 'Detail', 'Open questions'];
      return '<div class="bk-bar"><span class="bk-doc">Facial aesthetics trends – team review</span><span class="bk-meta">' + esc(d.s) + '</span></div>' +
        '<div class="bk-slides"><div class="bk-thumbs">' + thumbs.map((x, i) => '<div class="bk-th' + (i === 3 ? ' on' : '') + '"><span>' + (i + 1) + '</span>' + esc(x) + '</div>').join('') + '</div>' +
        '<div class="bk-stage"><div class="bk-slide"><h1>' + esc(d.t) + '</h1><div class="bk-sl2">' + list(d.b) + '<div>' + chart(d.ch, 420, 230) + '</div></div></div>' +
        '<div class="bk-spk">' + paras(d.p) + '</div></div></div>';
    },
    reader(d) {
      return '<div class="bk-bar"><span class="bk-doc">Reading list</span><span class="bk-meta">' + esc(d.s) + '</span></div>' +
        '<article class="bk-read"><div class="bk-kick">Facial aesthetics · Trends</div><h1>' + esc(d.t) + '</h1>' +
        '<p class="bk-sub">Saved for research · highlights on</p>' + paras(d.p.slice(0, 1)) + (d.q ? '<blockquote>' + esc(d.q) + '</blockquote>' : '') +
        paras(d.p.slice(1, 2)) + fig(d.ch) + paras(d.p.slice(2)) + '</article>';
    },
    dash(d) {
      return '<div class="bk-bar"><span class="bk-doc">' + esc(d.t) + '</span><span class="bk-meta">' + esc(d.s) + ' · refreshed 09:12</span></div>' +
        '<div class="bk-dash"><div class="bk-kpis">' + d.kp.map((k) => '<div class="bk-kpi"><div class="l">' + esc(k[0]) + '</div><div class="v">' + esc(k[1]) + '</div><div class="' + (/^\+/.test(k[2]) ? 'up' : /^[−-]/.test(k[2]) ? 'dn' : '') + '">' + esc(k[2]) + ' vs. prior</div></div>').join('') + '</div>' +
        '<div class="bk-cards"><div class="bk-card"><h3>Trend</h3>' + chart(d.ch, 560, 240) + '</div><div class="bk-card"><h3>By procedure</h3>' + table(d.tb) + '</div></div></div>';
    },
    notes(d) {
      return '<div class="bk-notes"><div class="bk-nlist"><div class="bk-toc-h">All notes</div>' +
        [d].concat(others(d).slice(0, 9)).map((x, i) => '<div class="bk-ni' + (i ? '' : ' on') + '"><b>' + esc(x.t) + '</b><span>' + (i ? (i + 1) + ' days ago' : esc(d.s)) + '</span></div>').join('') + '</div>' +
        '<div class="bk-nbody"><div class="bk-sub">' + esc(d.s) + '</div><h1>' + esc(d.t) + '</h1>' + paras(d.p) + list(d.b) + '</div></div>';
    },
    wiki(d) {
      return '<div class="bk-bar"><span class="bk-doc">Team knowledge base</span><span class="bk-meta">Search…</span></div>' +
        '<div class="bk-wrap"><nav class="bk-toc"><div class="bk-toc-h">Pages</div>' + others(d).filter((x) => x.k === 'wiki').concat([d]).map((x) => '<a>' + esc(x.t) + '</a>').join('') + '<a>Glossary</a><a>Reading list</a></nav>' +
        '<article class="bk-page"><div class="bk-crumb">' + esc(d.s) + '</div><h1>' + esc(d.t) + '</h1>' +
        '<div class="bk-info">' + table(d.tb) + '</div>' + paras(d.p) + '<h2>Open points</h2>' + list(d.b) + refs(d.rf) +
        '<p class="bk-sub">Last updated this week</p></article></div>';
    },
    pdf(d) {
      return '<div class="bk-pdfbar"><span>' + esc(d.s) + '</span><span>1 / ' + (8 + d.t.length % 9) + '</span><span>100%</span></div>' +
        '<div class="bk-pdf"><div class="bk-paper"><div class="bk-pj">Original research · Facial aesthetics</div><h1>' + esc(d.t) + '</h1>' +
        '<div class="bk-abs"><b>Abstract</b>' + paras(d.p) + '</div><div class="bk-cols"><h2>Table 1</h2>' + table(d.tb) +
        '<p>Values are rounded. Percentages may not sum to 100. See supplementary material for definitions and exclusions.</p>' + refs(d.rf) + '</div></div></div>';
    }
  };

  let cur = 0, el = null;
  function show(i) {
    el = el || document.getElementById('kd-bosskey');
    if (!el) return;
    cur = (i + PAGES.length) % PAGES.length;
    const d = PAGES[cur];
    el.className = 'on look-' + d.k;
    el.innerHTML = LOOKS[d.k](d);
    el.scrollTop = 0;
    document.title = d.t;
  }
  function pick() {
    let i = Math.floor(Math.random() * (PAGES.length - 1));
    if (i >= cur) i++;
    return i;
  }
  document.addEventListener('kd:bosskey', (ev) => { if (ev.detail && ev.detail.on) show(pick()); });
  // while the boss page is up, Left/Right flips pages and nothing reaches the game
  document.addEventListener('keydown', (ev) => {
    el = el || document.getElementById('kd-bosskey');
    if (!el || !el.classList.contains('on')) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
      show(cur + (ev.key === 'ArrowRight' ? 1 : -1));
      ev.preventDefault(); ev.stopImmediatePropagation();
    }
  }, true);

  KD.BossPages = { PAGES, show, count: PAGES.length };
})();
