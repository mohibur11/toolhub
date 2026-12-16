import { Card, EmptyState, PageHeader } from '@/components/ui';

export default function ComingSoon({ title, text, icon }: { title: string; text: string; icon: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <Card><EmptyState icon={icon} title="Coming in the next phase" text={text} /></Card>
    </div>
  );
}
