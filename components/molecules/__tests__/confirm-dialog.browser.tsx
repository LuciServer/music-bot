import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '../confirm-dialog';

describe('ConfirmDialog', () => {
  it('renders title/message and handles confirm and cancel actions', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title='Delete playlist'
        message='Are you sure?'
        confirmLabel='Delete'
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByText('Delete playlist')).toBeTruthy();
    expect(screen.getByText('Are you sure?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows busy state and disables both actions', () => {
    render(
      <ConfirmDialog
        open
        title='Delete'
        message='Wait'
        confirmLabel='Delete'
        busyLabel='Deleting'
        busy
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    const confirm = screen.getByRole('button', {
      name: 'Deleting',
    }) as HTMLButtonElement;
    const cancel = screen.getByRole('button', {
      name: 'Cancel',
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(cancel.disabled).toBe(true);
  });
});
