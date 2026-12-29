import { SECTIONS, setSectionHeadline, type Section } from '../../core';
import { store } from '../store/use-store';
import { TextField } from './TextField';

export function HeadlineField({ section }: { section: Section }) {
  return (
    <TextField
      id={`s-${section.id}-headline`}
      label="Headline (optional)"
      help={`State the finding, not the topic. Left empty, the page shows "${SECTIONS[section.kind].label}".`}
      value={section.headline ?? ''}
      onChange={(v) => store.edit((d) => setSectionHeadline(d, section.id, v))}
    />
  );
}
