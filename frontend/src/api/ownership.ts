import { apiRequest } from './client';

export type TransferTarget = { id: string; kind: 'file' | 'directory'; name: string };
type TransferRequest =
  | {
      action: 'create';
      kind: TransferTarget['kind'];
      id: string;
      recipient: string;
      password: string;
    }
  | { action: 'accept' | 'cancel' | 'decline'; id: string };
export function changeOwnership(token: string, request: TransferRequest) {
  return apiRequest<void>('/ownership-transfers', {
    method: 'POST',
    token,
    body: JSON.stringify(request),
  });
}
