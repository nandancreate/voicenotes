import { notFound } from 'next/navigation';
import { CleanupPreview } from '@/components/CleanupPreview';
import { SAMPLE_NOTES } from '@/data/sampleData';

interface CleanupPageProps {
  params: Promise<{ id: string }>;
}

export default async function CleanupPage({ params }: CleanupPageProps) {
  const { id } = await params;
  const note = SAMPLE_NOTES.find((item) => item.id === id);

  if (!note) {
    notFound();
  }

  return <CleanupPreview note={note} />;
}
