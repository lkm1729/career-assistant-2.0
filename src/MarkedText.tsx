import { splitPlaceholders } from '../shared/placeholders';

export function MarkedText({
  text,
  needsConfirmation,
}: {
  text: string;
  needsConfirmation?: boolean;
}) {
  return (
    <>
      {(needsConfirmation === undefined
        ? splitPlaceholders(text)
        : [{ text, needsConfirmation }]
      ).map((part, index) =>
        part.needsConfirmation ? (
          <span className="needs-confirmation" title="待你确认并填写" key={index}>
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
