import { useCallback, useState } from 'react';
import type { CompareResult, SelectedFile } from './types';
import { TopBar } from './components/TopBar';
import { StartScreen } from './components/StartScreen';
import { CompareWorkspace } from './components/CompareWorkspace';
import { classifyFile, compareParsed, categoryLabels, friendlyError, parseFile } from './lib/files';

interface FilesState {
  old: SelectedFile | null;
  new: SelectedFile | null;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

export default function App() {
  const [files, setFiles] = useState<FilesState>({ old: null, new: null });
  const [result, setResult] = useState<CompareResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mismatch =
    files.old && files.new && files.old.category !== files.new.category
      ? `两侧文件类型不同：左侧为 ${categoryLabels[files.old.category]}，右侧为 ${categoryLabels[files.new.category]}。请选择同一类型的文件。`
      : null;
  const ready = Boolean(files.old && files.new && !mismatch);

  const handleChoose = (side: 'old' | 'new', file: File) => {
    const classified = classifyFile(file);
    if (!classified.ok) {
      setError(classified.message);
      return;
    }
    setError(null);
    setFiles((previous) => ({
      ...previous,
      [side]: { file, category: classified.category },
    }));
  };

  const handleClear = (side: 'old' | 'new') => {
    setFiles((previous) => ({ ...previous, [side]: null }));
    setError(null);
  };

  const handleSwap = () => {
    setFiles((previous) => ({ old: previous.new, new: previous.old }));
    setError(null);
  };

  const handleCompare = async () => {
    if (!files.old || !files.new || busy || mismatch) return;
    setBusy(true);
    setError(null);
    try {
      setBusyLabel('正在解析原始版本…');
      await nextPaint();
      const oldDoc = await parseFile(files.old.file, files.old.category);

      setBusyLabel('正在解析对比版本…');
      await nextPaint();
      const newDoc = await parseFile(files.new.file, files.new.category);

      setBusyLabel('正在对齐内容、生成差异…');
      await nextPaint();
      const compared = compareParsed(oldDoc, newDoc);
      setResult(compared);
      window.scrollTo({ top: 0 });
    } catch (caught) {
      setError(friendlyError(caught));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleReset = useCallback(() => {
    setResult(null);
    setError(null);
    window.scrollTo({ top: 0 });
  }, []);

  const handleHome = useCallback(() => {
    if (result) handleReset();
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [result, handleReset]);

  return (
    <div className={`app-shell ${result ? 'is-workspace' : 'is-home'}`}>
      <TopBar onHome={handleHome} hasResult={Boolean(result)} />

      {result && files.old && files.new ? (
        <CompareWorkspace
          result={result}
          oldFile={files.old}
          newFile={files.new}
          onReset={handleReset}
        />
      ) : (
        <StartScreen
          oldFile={files.old}
          newFile={files.new}
          onChoose={handleChoose}
          onClear={handleClear}
          onSwap={handleSwap}
          onCompare={handleCompare}
          busy={busy}
          busyLabel={busyLabel}
          error={error}
          onDismissError={() => setError(null)}
          ready={ready}
          mismatch={mismatch}
        />
      )}
    </div>
  );
}
