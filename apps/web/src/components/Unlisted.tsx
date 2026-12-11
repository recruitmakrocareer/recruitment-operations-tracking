// "Not in the list": a recruiter name that is no longer (or not yet) in the Recruiter list. One component for the list, the owners page and the Workload table.
import { Badge } from '@/components/ui/badge';
import { T } from '@/labels';

export const Unlisted = () => <Badge variant="warning-light" size="sm" className="ml-1.5" title={T.common.notListedHint}>{T.common.notListed}</Badge>;
