import { RangeSetBuilder, StateField } from '@codemirror/state';
import type { EditorState } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import { BOOK_FIELDS } from './book-layout.ts';

const hiddenLine = Decoration.line({ class: 'hardcover-sync-marker-line' });
const sectionMarker = /^<!-- hardcover-sync:(?:book-info(?::(?:start|end))?|highlights:(?:start|end)|reading-lists) -->[ \t]*$/;
const fieldMarker = /^<!-- hardcover-sync:field(?::(?:start|end))? (hardcover_[a-z_]+) -->[ \t]*$/;

function buildDecorations(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let fence = '';
  for (let number = 1; number <= state.doc.lines; number++) {
    const line = state.doc.line(number);
    const delimiter = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line.text);
    if (fence) {
      if (delimiter && delimiter[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = '';
      continue;
    }
    if (delimiter) {
      fence = delimiter[1];
      continue;
    }
    const field = fieldMarker.exec(line.text)?.[1];
    if (sectionMarker.test(line.text) || (field && (field === 'hardcover_id' || Object.hasOwn(BOOK_FIELDS, field)))) {
      // A line class lets CSS collapse the marker without replacing its newline.
      builder.add(line.from, line.from, hiddenLine);
    }
  }
  return builder.finish();
}

// @lat: [[sync#Field placeholders]]
export function hideSyncMarkers(livePreview: StateField<boolean>): StateField<DecorationSet> {
  const isLive = (state: EditorState) => state.field(livePreview, false) === true;
  return StateField.define<DecorationSet>({
    create: state => isLive(state) ? buildDecorations(state) : Decoration.none,
    update(decorations, transaction) {
      if (!isLive(transaction.state)) return Decoration.none;
      return transaction.docChanged || !isLive(transaction.startState) ? buildDecorations(transaction.state) : decorations;
    },
    provide: field => EditorView.decorations.from(field)
  });
}
