import { QuizView } from '@/components/QuizView';

interface QuizPageProps {
  params: Promise<{ id: string }>;
}

export default async function QuizPage({ params }: QuizPageProps) {
  const { id } = await params;
  return <QuizView noteId={id} />;
}
