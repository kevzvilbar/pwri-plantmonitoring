/**
 * DataCorrections.tsx
 * ═══════════════════
 * Unified correction hub — replaces the scattered Admin → Normalization panel,
 * the Pending Readings queue, and the per-row ReadingHistoryDialog corrections.
 *
 * Tabs
 * ────
 * 1. Pending Review  — readings auto-flagged by the DB trigger awaiting approval.
 *                      Bulk approve/retract + inline chain context.
 * 2. Correction Inbox — all active backward or erroneous readings still norm_status='normal'.
 *                      Admin can edit value (cascade), retract, or mark as replacement.
 * 3. Edit History    — reading_normalizations audit trail.
 * 4. Operator Stats  — rolling 30-day error rate table.
 */

import { useAuth } from '@/hooks/useAuth';
import { useUrlTab } from '@/hooks/useUrlTab';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ReviewWorkbenchBar } from '@/components/workbench/ReviewWorkbenchBar';
import { ClipboardCheck, Inbox, History, Users, ShieldAlert } from 'lucide-react';
import { 
  usePendingCount, 
  useCorrectionRequestsCount, 
  useInboxCount 
} from '../hooks/useCorrections';
import { PendingReviewTab } from '../dataCorrections/tabs/PendingReviewTab';
import { CorrectionInboxTab } from '../dataCorrections/tabs/CorrectionInboxTab';
import { EditHistoryTab } from '../dataCorrections/tabs/EditHistoryTab';
import { OperatorStatsTab } from '../dataCorrections/tabs/OperatorStatsTab';

const CORRECTION_TABS = ['pending', 'inbox', 'history', 'operators'] as const;

export default function DataCorrectionsPage() {
  const { isAdmin, isManager, isDataAnalyst } = useAuth();
  // The Dashboard links to ?tab=history.
  const [tab, setTab] = useUrlTab('tab', CORRECTION_TABS, 'pending');
  const { data: pendingCount = 0 } = usePendingCount();
  const { data: corrReqsCount = 0 } = useCorrectionRequestsCount();
  const { data: inboxCount = 0 } = useInboxCount();

  if (!isAdmin && !isManager && !isDataAnalyst) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Card className="p-8 text-center space-y-2 max-w-sm">
          <ShieldAlert className="h-8 w-8 mx-auto text-danger" />
          <h2 className="font-semibold">Access restricted</h2>
          <p className="text-sm text-muted-foreground">Data Corrections requires Admin, Manager, or Data Analyst access.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4 animate-fade-in">
      <PageHeader
        title="Data Corrections"
        subtitle={<span className="hidden sm:inline">Review flagged readings, approve operator requested corrections, retract errors, and track data quality in one place.</span>}
      />

      <ReviewWorkbenchBar activeSection="corrections" />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 gap-1 h-auto w-full">
          <TabsTrigger value="pending" className="min-h-10 gap-1.5 text-xs">
            <ClipboardCheck className="h-3.5 w-3.5" />
            Pending Reviews
            {(pendingCount > 0 || corrReqsCount > 0) && (
              <Badge className="ml-1 min-h-5 min-w-5 px-1.5 text-xs tabular-nums bg-destructive text-destructive-foreground">
                {pendingCount + corrReqsCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="inbox" className="min-h-10 gap-1.5 text-xs">
            <Inbox className="h-3.5 w-3.5" />
            Inbox
            {inboxCount > 0 && (
              <Badge className="ml-1 min-h-5 min-w-5 px-1.5 text-xs tabular-nums bg-warn text-warn-foreground">
                {inboxCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="history" className="min-h-10 gap-1.5 text-xs">
            <History className="h-3.5 w-3.5" />
            History &amp; Audits
          </TabsTrigger>
          <TabsTrigger value="operators" className="min-h-10 gap-1.5 text-xs">
            <Users className="h-3.5 w-3.5" />
            Operator Accuracy
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="mt-4">
          <PendingReviewTab />
        </TabsContent>
        <TabsContent value="inbox" className="mt-4">
          <CorrectionInboxTab />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <EditHistoryTab />
        </TabsContent>
        <TabsContent value="operators" className="mt-4">
          <OperatorStatsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
