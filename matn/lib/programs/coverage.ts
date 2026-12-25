/**
 * أين ذهب كل حقل من ملف المالك الخام. المفتاح مسار الحقل (الفهارس []) والقيمة مكانه في Program.
 * اختبار tests/unit/programs-fidelity.test.ts يمشي على كل مسار في الملف ويفشل إذا وُجد حقل
 * ليس هنا ولا في intentionallyUnmapped؛ فلا يُهمل حقل بصمت.
 */
export const mappedRawPaths: Readonly<Record<string, string>> = {
  schemaVersion: "Program.sourceSchemaVersion + Program.version",
  language: "Program.sourceLanguage",
  "muscles[].id": "Program.muscles[].sourceId + .id (بعد التحويل)",
  "muscles[].nameAr": "Program.muscles[].name.ar",
  "days[].order": "ProgramDay.order + ترتيب days و defaultWeek",
  "days[].key": "ProgramDay.id + بادئة معرّفات البلوكات والبنود",
  "days[].titleAr": "ProgramDay.name.ar",
  "days[].shortAr": "ProgramDay.shortName.ar",
  "days[].durationAr": "ProgramDay.durationText.ar + estMinutesRange + estMinutes",
  "days[].introAr": "ProgramDay.intro.ar",
  "days[].coachNoteAr": "ProgramDay.coachNote.ar",
  "days[].mobility[].nameAr": "ProgramDay.mobility[].name.ar",
  "days[].mobility[].doseAr": "ProgramDay.mobility[].dose.ar",
  "days[].groups[].nameAr": "ProgramDay.sections[].name.ar (+ عنوان بلوك الدائرة)",
  "days[].groups[].noteAr": "ProgramDay.sections[].note.ar (+ ProgramBlock.note إن كانت المجموعة بلوكًا واحدًا)",
  "days[].groups[].exercises[].id": "ProgramItem.exerciseId + ProgramItem.id",
  "days[].groups[].exercises[].nameAr": "ProgramItem.name.ar",
  "days[].groups[].exercises[].nameEn": "ProgramItem.name.en",
  "days[].groups[].exercises[].typeAr": "ProgramItem.kindLabel.ar + kind + source.typeAr",
  "days[].groups[].exercises[].sets": "ProgramItem.sets (+ ProgramBlock.rounds للدائرة والفترات والسوبر ست)",
  "days[].groups[].exercises[].setLabelAr": "ProgramItem.setUnit + source.setLabelAr",
  "days[].groups[].exercises[].target": "ProgramItem.target + source.target",
  "days[].groups[].exercises[].targetUnitAr": "ProgramItem.target (kind/perSide/approx) + source.targetUnitAr",
  "days[].groups[].exercises[].restAr": "ProgramItem.restSec + restRangeSec + source.restAr (+ ProgramBlock.restSec)",
  "days[].groups[].exercises[].warmupSets": "ProgramItem.warmupSets",
  "days[].groups[].exercises[].primaryMuscles[]": "ProgramItem.primaryMuscles[] (بعد التحويل) + ProgramDay.focus",
  "days[].groups[].exercises[].secondaryMuscles[]": "ProgramItem.secondaryMuscles[] (بعد التحويل)",
  "days[].groups[].exercises[].cueAr": "ProgramItem.cue.ar",
  "days[].groups[].exercises[].supersetNoteAr": "ProgramItem.supersetNote.ar + بلوك superset مع التمرين التالي",
  "days[].groups[].exercises[].alternative.nameAr": "ProgramItem.alternatives[0].name.ar",
  "days[].groups[].exercises[].alternative.nameEn": "ProgramItem.alternatives[0].name.en",
  "days[].groups[].exercises[].barbellOptionFromWeek5": "ProgramItem.variants (غير موجود إذا كانت القيمة null)",
  "days[].groups[].exercises[].barbellOptionFromWeek5.nameAr": "ProgramItem.variants[0].name.ar",
  "days[].groups[].exercises[].barbellOptionFromWeek5.nameEn": "ProgramItem.variants[0].name.en",
  "days[].groups[].exercises[].barbellOptionFromWeek5.cueAr": "ProgramItem.variants[0].cue.ar",
  "phases[].weeksAr": "ProgramPhase.weeksText.ar + weekFrom + weekTo",
  "phases[].nameAr": "ProgramPhase.name.ar",
  "phases[].itemsAr[]": "ProgramPhase.itemsText[].ar (+ rules و nutritionNotes)",
  "tips[].titleAr": "Program.tips[].title.ar",
  "tips[].bodyAr": "Program.tips[].body.ar",
};

/** حقول في الملف الخام قررنا عمدًا ألا ننقلها. فارغة: كل شيء منقول. */
export const intentionallyUnmapped: readonly string[] = [];
