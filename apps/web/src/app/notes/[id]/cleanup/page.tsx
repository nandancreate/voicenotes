import { CleanupPreview } from '@/components/CleanupPreview';

interface CleanupPageProps {
  params: Promise<{ id: string }>;
}

export default async function CleanupPage({ params }: CleanupPageProps) {
  const { id } = await params;
  return <CleanupPreview noteId={id} />;
}
