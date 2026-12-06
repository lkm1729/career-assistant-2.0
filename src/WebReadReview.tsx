import { useEffect, useState } from 'react';
import type { VacancyReview } from '../shared/vacancy';
import { screenshotDifferences } from '../shared/web-verification';
import { useUi } from './ui-locale';

export function WebReadReview({ review, body }: { review: VacancyReview; body: string }) {
  const t = useUi();
  const [read, setRead] = useState<({ text: string; uncertain: boolean } | null)[]>([]);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let active = true;
    async function verify() {
      for (let i = 0; active && i < review.images.length; i++) {
        let result;
        try {
          result = await window.career!.vacancy.checkScreen(review.id, i);
        } catch {
          result = null;
        }
        if (active) setRead((rows) => [...rows, result]);
      }
    }
    // Defer past React's setup/cleanup probe before starting local OCR.
    const timer = setTimeout(() => void verify(), 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [review]);
  const total = review.images.length;
  const status =
    read.length < total
      ? '正在本机核对截图…'
      : read.some((row) => !row || row.uncertain)
        ? '部分画面需人工核对'
        : '已完成截图核对';
  return (
    <section className="source-list web-read-review" aria-label={t('分段截图核对')}>
      <p>
        {t(
          !total
            ? '已取得正文。可打开内置浏览器补充截图。'
            : review.coverage === 'complete'
              ? '已读到当前页面底部'
              : '截图仅覆盖部分页面，可能有尚未载入的内容。',
        )}
        {' · '}
        {total} {t('张图')}
      </p>
      {total > 0 && (
        <>
          <p role="status">
            <span className={read.length < total ? 'ai-thinking' : undefined}>
              {t(status)} {read.length}/{total}
            </span>
          </p>
          <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
            <summary>{t('查看截图及可能遗漏的文字')}</summary>
            {expanded && (
              <>
                <small>{t('请对照原图编辑正文。差异可能包含导航、换行或识别误差。')}</small>
                {review.images.map((image, index) => {
                  const result = read[index];
                  const lines = result ? screenshotDifferences(result.text, body) : [];
                  return (
                    <figure key={index} className="site-frame">
                      <figcaption>
                        {t('网页截图')} {index + 1}
                      </figcaption>
                      <img
                        className="site-shot"
                        loading="lazy"
                        src={image}
                        alt={t('网页截图') + ' ' + (index + 1)}
                      />
                      {result === null || result?.uncertain ? (
                        <p>{t('本屏文字识别不确定，请对照原图。')}</p>
                      ) : null}
                      {lines.length ? (
                        <pre className="vacancy-snippet">{lines.join('\n')}</pre>
                      ) : (
                        result && !result.uncertain && <small>{t('本屏未发现额外文字。')}</small>
                      )}
                    </figure>
                  );
                })}
              </>
            )}
          </details>
        </>
      )}
    </section>
  );
}
