'use client';

import { useRouter, useParams } from 'next/navigation';
import { QuestionFormInner } from '@/components/admin/content/question-form/question-form-inner';

export default function QuestionFormPage() {
  const router = useRouter();
  const params = useParams();
  const questionId = params.id as string;

  return (
    <div className="mx-auto max-w-4xl">
      <QuestionFormInner
        questionId={questionId}
        onSaved={(q, isCreateAnother) => {
          if (!isCreateAnother) {
            router.push('/dashboard/content/questions');
          }
        }}
        onCancel={() => {
          router.push('/dashboard/content/questions');
        }}
      />
    </div>
  );
}
