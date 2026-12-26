import { NoteEditor } from '@/components/NoteEditor';

interface NotePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dictating?: string; share?: string }>;
}

export default async function NotePage({ params, searchParams }: NotePageProps) {
  const { id } = await params;
  const { dictating, share } = await searchParams;

  return (
    <NoteEditor
      noteId={id}
      initialDictating={dictating === '1'}
      initialShare={share === '1'}
    />
  );
}
