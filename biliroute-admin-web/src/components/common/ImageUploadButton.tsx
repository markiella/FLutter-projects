import { useRef, useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import { imageUploadApi, type UploadFolder } from '../../api/imageUpload.api';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

interface Props {
  folder: UploadFolder;
  /** Called with the permanent link once the image is stored. */
  onUploaded: (url: string) => void;
  label?: string;
}

/** "Upload image" button: picks a file, stores it through the API (Cloudinary) and hands back its link. */
export default function ImageUploadButton({ folder, onUploaded, label = 'Upload image' }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('That image is larger than 5 MB. Choose a smaller one.');
      return;
    }
    setBusy(true);
    try {
      const saved = await imageUploadApi.upload(file, folder);
      onUploaded(saved.url);
    } catch (e) {
      const message = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      setError(message || 'Upload failed. Check your connection and try again.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '0.25rem' }}>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        style={{ display: 'none' }}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        style={{
          padding: '0.625rem 1rem',
          backgroundColor: busy ? '#CBD5E1' : '#FFFFFF',
          color: 'var(--royal-blue)',
          border: '1px solid var(--royal-blue)',
          borderRadius: '8px',
          fontWeight: 600,
          fontSize: '0.85rem',
          cursor: busy ? 'wait' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '0.35rem',
          whiteSpace: 'nowrap',
        }}
      >
        {busy ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Upload size={16} />}
        {busy ? 'Uploading…' : label}
      </button>
      {error && <span style={{ color: '#DC2626', fontSize: '0.75rem', maxWidth: '16rem' }}>{error}</span>}
    </div>
  );
}
