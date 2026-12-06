import { useEffect, useState } from 'react';
import { layoutCss, printStyle, type PrintBlock, type PrintPreset } from '../shared/print-document';
import type { ResumeLayout } from '../shared/resume-layout';
import type { WordLayoutPage } from '../shared/contracts';
import { ContactLink } from './ContactLink';
import { PrintSheet } from './PrintSheet';
import { useUi } from './ui-locale';

export function WordLayoutSheet({
  blocks,
  preset,
  layout,
  resume,
}: {
  blocks: PrintBlock[];
  preset: PrintPreset;
  layout: ResumeLayout;
  resume: boolean;
}) {
  const t = useUi();
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<{ page: number; value: WordLayoutPage }>();
  const [failed, setFailed] = useState(false);
  const layoutJson = JSON.stringify(layout);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        void window
          .career!.design.wordPage(blocks, preset, JSON.parse(layoutJson), page)
          .then((value) => {
            if (active) setPreview({ page, value });
          })
          .catch(() => {
            if (active) setFailed(true);
          });
      },
      page === 1 ? 320 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [blocks, preset, layoutJson, page]);
  function turn(value: number) {
    setFailed(false);
    setPage(value);
  }
  const pages = preview?.value.pages;
  const result = preview?.page === page ? preview.value : undefined;
  const pending = !result && !failed;
  const links = [
    ...new Set(
      blocks.flatMap((block) => block.runs?.flatMap((run) => (run.href ? [run.href] : [])) ?? []),
    ),
  ];
  return (
    <>
      <p className="print-count" role="status" aria-label={t('A4 页数')}>
        {pages ? t('A4 页数') + ' · ' + pages + ' ' + t('页') : !failed && t('正在计算 A4 页数…')}
        {resume && pages && pages > 1 ? ' · ' + t('建议精简至一页，也可以直接导出全部页面。') : ''}
        {failed && t('无法显示 Word 页面预览。以下为兼容排版预览，可直接保存 Word 文档。')}
      </p>
      {pages && pages > 1 ? (
        <div className="design-actions">
          <button className="secondary" disabled={page === 1} onClick={() => turn(page - 1)}>
            {t('上一页')}
          </button>
          <span>
            {page} / {pages}
          </span>
          <button className="secondary" disabled={page === pages} onClick={() => turn(page + 1)}>
            {t('下一页')}
          </button>
        </div>
      ) : null}
      {result ? (
        <>
          <div key={page} className="print-scroll word-layout">
            <div className="word-page">
              <img
                decoding="async"
                width={result.width}
                height={result.height}
                src={result.image}
                alt={t('Word 排版预览') + ' · ' + page + ' / ' + result.pages}
              />
              {result.links.map((link, i) => (
                <span
                  key={i}
                  className="word-link-box"
                  style={{
                    left: link.left + '%',
                    top: link.top + '%',
                    width: link.width + '%',
                    height: link.height + '%',
                  }}
                >
                  <ContactLink href={link.href}>
                    <span className="word-link-text">{link.href}</span>
                  </ContactLink>
                </span>
              ))}
            </div>
          </div>
          <details>
            <summary>{t('查看正文与链接')}</summary>
            <div>
              {links.map((href) => (
                <p key={href}>
                  <ContactLink href={href}>{href}</ContactLink>
                </p>
              ))}
            </div>
            <pre className="word-preview-text">{blocks.map((b) => b.text).join('\n\n')}</pre>
          </details>
        </>
      ) : failed ? (
        <>
          <style>{printStyle + layoutCss(preset, layout)}</style>
          <PrintSheet blocks={blocks} preset={preset} layoutJson={layoutJson} />
        </>
      ) : (
        pending && (
          <div className="print-scroll word-pending" aria-busy="true">
            {pages ? <p role="status">{t('正在显示页面…')}</p> : null}
          </div>
        )
      )}
    </>
  );
}
