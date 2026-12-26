import { SharedNoteView } from '@/components/SharedNoteView';

interface SharedPageProps {
  params: Promise<{ token: string }>;
}

export default async function SharedNotePage({ params }: SharedPageProps) {
  const { token } = await params;
  return <SharedNoteView token={token} />;
}
