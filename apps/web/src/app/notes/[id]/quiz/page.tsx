import { notFound } from 'next/navigation';
import { QuizView } from '@/components/QuizView';
import { SAMPLE_NOTES } from '@/data/sampleData';

interface QuizPageProps {
  params: Promise<{ id: string }>;
}

export default async function QuizPage({ params }: QuizPageProps) {
  const { id } = await params;
  const note = SAMPLE_NOTES.find((item) => item.id === id);

  if (!note) {
    notFound();
  }

  return <QuizView note={note} />;
}
