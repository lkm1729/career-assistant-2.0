import { memo } from 'react';
import { layoutBlocks, type PrintBlock, type PrintPreset } from '../shared/print-document';
import { resolveLayout, type ResumeLayout } from '../shared/resume-layout';
import { ContactLink } from './ContactLink';
import { MarkedText } from './MarkedText';
import { splitPlaceholderRuns } from '../shared/placeholders';

type Props = { blocks: PrintBlock[]; preset: PrintPreset; layoutJson: string };
export const PrintSheet = memo(function PrintSheet({ blocks, preset, layoutJson, workbench }: Props & { workbench?:boolean }) {
  const hints: ResumeLayout = JSON.parse(layoutJson);
  const visibleBlocks = workbench ? blocks : layoutBlocks(blocks, resolveLayout(preset, hints).rule);
  return (
    <div className={workbench ? 'letter-reading' : 'print-scroll'}>
      <article className={'print-sheet' + (workbench ? ' letter-workbench' : '')} data-preset={preset}>
        {visibleBlocks.map((b, i) => {
          if (b.kind === 'hr') return <hr key={i}/>;
          const Tag = b.kind === 'li' ? 'p' : b.kind;
          return (
            <Tag
              key={i}
              data-omit-top-rule={b.omitTopRule ? '' : undefined}
              data-heading={
                b.kind.startsWith('h')
                  ? hints.headings?.findIndex((h) => h.text === b.text)
                  : undefined
              }
              className={b.kind === 'li' ? 'print-li' : b.firstLine ? 'letter-body' : undefined}
            >
              {b.kind === 'li' ? (b.marker ?? '•') + ' ' : ''}
              {b.runs ? splitPlaceholderRuns(b.runs).map((r,j)=>{
                const marked = <MarkedText text={r.text} needsConfirmation={r.needsConfirmation}/>;
                const inner = r.italic ? <em>{marked}</em> : marked;
                const text = <span className={r.contact?'letter-contact':undefined}>{r.bold?<strong>{inner}</strong>:inner}</span>;
                return r.href ? <ContactLink key={j} href={r.href} className="letter-link">{text}</ContactLink> : <span key={j}>{text}</span>;
              }) : <MarkedText text={b.text}/>}
            </Tag>
          );
        })}
      </article>
    </div>
  );
});
