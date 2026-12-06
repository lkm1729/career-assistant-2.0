import type { WorkspaceDraft } from './contracts';
import type { Material, PastedMaterial } from './materials';
import { emptyVacancy, vacancyInput, vacancyLimits, type VacancyDraft } from './vacancy';

function materialFromForm(form: VacancyDraft, reference = false): PastedMaterial {
  const text = reference ? form.body.trim() : vacancyInput(form);
  return {
    title: form.title.trim() || (reference ? '职缺参考资料' : '职缺内容'),
    text,
    sourceUrl: form.url || undefined,
    jobSource: {
      group: reference ? 'reference' : 'posting',
      tag: form.tag ?? '',
      form: {
        title: form.title,
        company: form.company,
        employment: form.employment ?? '',
        bodyStart: text.length - form.body.trim().length,
      },
    },
  };
}

/** Recover the exact Beta 9 handoff envelope without trying to classify free prose. */
export function handoffFacts(stage: 'match' | 'resume', source: WorkspaceDraft) {
  if (stage === 'match') return source.document;
  const oldJob = source.applicationJob;
  if (oldJob && oldJob === source.prompt) return '';
  const prefix = oldJob + '\n\n候选人提供的经历：\n';
  return oldJob && source.prompt.startsWith(prefix)
    ? source.prompt.slice(prefix.length)
    : source.prompt;
}

export function handoffJobs(stage: 'match' | 'resume', source: WorkspaceDraft, items: Material[]) {
  const jobs = items.filter((i) => i.purpose === 'job');
  const selected = jobs.filter((i) => i.selected && i.status !== 'failed');
  const forms: PastedMaterial[] = [];
  const hasText = (text: string) =>
    [...selected.flatMap((i) => i.pages.map((p) => p.text)), ...forms.map((f) => f.text)].includes(
      text,
    );
  const vacancy = source.vacancy;
  const typedJob = (stage === 'match' ? source.prompt : source.applicationJob)?.trim();
  // Saved materials take precedence over unfinished edits in the vacancy form.
  if (
    !selected.some((i) => i.jobSource?.group === 'posting') &&
    vacancy?.body.trim() &&
    (!typedJob || typedJob === vacancyInput(vacancy)) &&
    !jobs.some((i) => i.pages[0]?.text === vacancyInput(vacancy))
  ) {
    forms.push(materialFromForm(vacancy));
  }
  if (typedJob && !hasText(typedJob)) {
    const group = [...selected, ...forms].some((i) => i.jobSource?.group === 'posting')
      ? 'reference'
      : 'posting';
    forms.push({
      title: '用于评估的岗位文字',
      text: typedJob,
      jobSource: {
        group,
        tag: '',
        ...(typedJob.length <= vacancyLimits.body
          ? { form: { title: '', company: '', employment: '', bodyStart: 0 } }
          : {}),
      },
    });
  }
  const ref = source.referenceDraft;
  if (
    ref?.body.trim() &&
    !jobs.some((i) => i.pages[0]?.text === ref.body.trim()) &&
    !hasText(ref.body.trim())
  )
    forms.push(materialFromForm(ref, true));
  const posting = selected.find((i) => i.jobSource?.group === 'posting');
  const pasted = forms.find((f) => f.jobSource?.group === 'posting');
  const fields = posting?.jobSource?.form ?? pasted?.jobSource?.form;
  const text = posting?.pages[0]?.text ?? pasted?.text;
  const targetForm: VacancyDraft | undefined =
    fields && text
      ? {
          ...emptyVacancy,
          url: posting?.sourceUrl ?? pasted?.sourceUrl ?? '',
          title: fields.title,
          company: fields.company,
          employment: fields.employment,
          tag: posting?.jobSource?.tag ?? pasted?.jobSource?.tag,
          body: text.slice(fields.bodyStart),
        }
      : undefined;
  return { selected, forms, targetForm };
}
