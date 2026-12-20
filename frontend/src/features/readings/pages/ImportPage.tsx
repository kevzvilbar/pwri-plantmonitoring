// Import page — Smart multi-format import panel.
// Replaces the former AI Universal / Wellmeter Parser tabs;
// those flows are available in Operations.
import SmartImportPanel from '../components/SmartImportPanel';
import { ReviewWorkbenchBar } from '@/components/workbench/ReviewWorkbenchBar';

export default function ImportPage() {
  return (
    <div className="space-y-4">
      <ReviewWorkbenchBar activeSection="import" />
      <SmartImportPanel />
    </div>
  );
}
