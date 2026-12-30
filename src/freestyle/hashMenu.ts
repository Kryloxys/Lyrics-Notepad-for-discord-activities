import * as monaco from 'monaco-editor/editor/editor.api';
// editor.api leaves the suggestion list out
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
import { HASH_TAGS } from './hashLines';

/** Editor options for the menu. Only a typed `#` opens it: nothing else offers suggestions. */
export const HASH_MENU_OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  quickSuggestions: false,
  suggestOnTriggerCharacters: true,
  wordBasedSuggestions: 'off',
  suggestSelection: 'first',
  suggestFontSize: 13,
  suggestLineHeight: 32,
  suggest: { showIcons: false },
  // Lets the menu stick out of the editor, whose container cuts off what overflows
  fixedOverflowWidgets: true,
};

/** Offers the tags after a `#` at the start of a line in this editor. */
export function registerHashMenu(editor: monaco.editor.ICodeEditor): monaco.IDisposable {
  return monaco.languages.registerCompletionItemProvider('plaintext', {
    triggerCharacters: ['#'],
    provideCompletionItems(model, { lineNumber, column }) {
      const before = model.getLineContent(lineNumber).slice(0, column - 1);
      // Providers are shared by every editor on the page
      if (model !== editor.getModel() || !/^\s*#[\w-]*$/.test(before)) return { suggestions: [] };
      const range = new monaco.Range(lineNumber, before.indexOf('#') + 1, lineNumber, column);
      return {
        suggestions: HASH_TAGS.map(({ tag, hint }, index) => ({
          label: { label: `#${tag}`, description: hint },
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: `#${tag} [$0]`,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          sortText: String(index),
          range,
        })),
      };
    },
  });
}
