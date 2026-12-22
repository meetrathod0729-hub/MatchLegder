#!/usr/bin/env python3
"""Generate deterministic synthetic multi-file MatchLedger load-test CSVs.
No customer or payment details are real.
Usage: python generate_stress_data.py --registrations 250000 --output ./data
"""
import argparse
import csv
import json
from pathlib import Path


def generate(n: int, output: Path) -> dict:
    if n < 20 or n % 20:
        raise ValueError('Use a registration count of at least 20, divisible by 20.')
    output.mkdir(parents=True, exist_ok=True)
    paths = {k: output / f'{k}.csv' for k in ('registrations', 'payments', 'tickets')}

    with paths['registrations'].open('w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['registration_id', 'amount_due'])
        for i in range(1, n + 1):
            w.writerow([f'REG-{i:08d}', '500.00'])

    payment_rows = 0
    with paths['payments'].open('w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['transaction_id', 'registration_id', 'amount', 'status'])
        for i in range(1, n + 1):
            r = i % 20
            if r == 0:  # No payment on file.
                continue
            status = 'PENDING' if r == 1 else 'SUCCESS'
            amount = '450.00' if r == 2 else '500.00'
            w.writerow([f'TXN-{i:08d}', f'REG-{i:08d}', amount, status])
            payment_rows += 1
        for i in range(1, n // 20 + 1):
            w.writerow([f'ORPHAN-{i:08d}', f'UNKNOWN-{i:08d}', '500.00', 'SUCCESS'])
            payment_rows += 1

    ticket_rows = 0
    with paths['tickets'].open('w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['ticket_id', 'registration_id', 'qr_code'])
        for i in range(1, n + 1):
            if i % 10 == 0:  # No ticket row.
                continue
            qr = '' if i % 10 == 1 else f'QR-{i:08d}'
            w.writerow([f'TKT-{i:08d}', f'REG-{i:08d}', qr])
            ticket_rows += 1

    truth = {
        'dataset': 'Synthetic MatchLedger deterministic stress test; not real customers',
        'registrations': n,
        'payment_rows': payment_rows,
        'ticket_rows': ticket_rows,
        'expected_payment_groups': {
            'registrations_without_payment': n // 20,
            'registrations_pending_payment': n // 20,
            'registrations_with_amount_mismatch': n // 20,
            'registrations_with_single_successful_500_payment': 17 * n // 20,
            'unlinked_successful_payments': n // 20
        },
        'expected_qr_groups': {
            'registrations_with_no_ticket_row': n // 10,
            'registrations_with_blank_qr': n // 10,
            'registrations_with_allocated_qr': 8 * n // 10,
            'total_qr_allocation_missing': 2 * n // 10
        },
        'notes': [
            'Amounts are decimal rupees, e.g. 500.00. Confirm your CSV parser interprets this format.',
            'Counts above describe deliberately planted input conditions. Exact app statuses depend on matching engine rules.',
            'Files exceed current MatchLedger upload and row-count limits. Do not raise limits without redesigning memory use.',
            'Unlinked payment rows are expected to be classified separately by reconciliation matching.',
            'QR checks must not be claimed as passed unless the entire dataset is processed.'
        ]
    }
    (output / 'expected_counts.json').write_text(json.dumps(truth, indent=2) + '\n', encoding='utf-8')
    return truth


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--registrations', type=int, default=250000)
    parser.add_argument('--output', type=Path, default=Path('matchledger_stress'))
    args = parser.parse_args()
    print(json.dumps(generate(args.registrations, args.output), indent=2))
