import { EditorView, basicSetup } from 'codemirror';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorState } from '@codemirror/state';

/**
 * StrategyEditor — manages the CodeMirror Python editor.
 */
export class StrategyEditor {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.editorView = null;
  }

  /**
   * Initialize (or reinitialize) the editor with content.
   * @param {string} content - Python code
   */
  init(content = '') {
    // Destroy previous instance
    if (this.editorView) {
      this.editorView.destroy();
      this.editorView = null;
    }

    const state = EditorState.create({
      doc: content,
      extensions: [
        basicSetup,
        python(),
        oneDark,
        EditorView.theme({
          '&': { height: '100%', background: '#0a0e17' },
          '.cm-content': { padding: '16px 0' },
          '.cm-gutters': {
            background: '#0a0e17',
            borderRight: '1px solid rgba(255,255,255,0.06)',
            color: '#475569',
          },
          '.cm-activeLineGutter': { background: 'rgba(255,255,255,0.03)' },
          '.cm-activeLine': { background: 'rgba(255,255,255,0.02)' },
          '.cm-cursor': { borderLeftColor: '#3b82f6' },
          '.cm-selectionBackground': { background: 'rgba(59,130,246,0.2) !important' },
        }),
      ],
    });

    this.editorView = new EditorView({
      state,
      parent: this.container,
    });
  }

  /**
   * Get the current editor content.
   * @returns {string}
   */
  getContent() {
    if (!this.editorView) return '';
    return this.editorView.state.doc.toString();
  }

  /**
   * Destroy the editor.
   */
  destroy() {
    if (this.editorView) {
      this.editorView.destroy();
      this.editorView = null;
    }
  }
}
