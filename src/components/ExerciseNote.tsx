import { useState } from 'preact/hooks';
import { NOTE_MAX, setExerciseNote } from '../lib/settings';
import { IconNote } from './icons';
import { Sheet } from './ui';

/** Ivan's own note for an exercise: seat height, which machine, grip. A swap keeps its own note. */
export function NoteRow({ noteKey, name, note }: { noteKey: string; name: string; note: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const start = () => {
    setText(note ?? '');
    setOpen(true);
  };
  return (
    <>
      <button type="button" class={`note-row${note ? ' has-note' : ''}`} aria-label={note ? `Your note: ${note}. Tap to change` : undefined} onClick={start}>
        <IconNote size={18} />
        <span>{note ?? 'Add a note'}</span>
      </button>
      {open && (
        <Sheet title={`Note for ${name.toLowerCase()}`} onClose={() => setOpen(false)}>
          <textarea
            class="sweat-input paste-box"
            rows={3}
            maxLength={NOTE_MAX}
            aria-label="Your note"
            placeholder="Seat on 4, back pad on 2, the machine by the window"
            value={text}
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          />
          <div class="small muted">You see it every time you do this exercise. Leave it empty to remove the note.</div>
          <button
            type="button"
            class="btn-save"
            onClick={() => {
              setExerciseNote(noteKey, text);
              setOpen(false);
            }}
          >
            Save
          </button>
        </Sheet>
      )}
    </>
  );
}
