import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ModelCatalogEntry } from '../types';
import { formatBytes } from '../services/modelStore';

export function ModelListItem({
  entry,
  installed,
  active,
  queued,
  progressFraction,
  isDefault,
  onDownload,
  onDelete,
  onCancelActive,
  onCancelQueued,
  onSetDefault,
}: {
  entry: ModelCatalogEntry;
  installed: boolean;
  active: boolean;
  queued: boolean;
  progressFraction: number;
  isDefault: boolean;
  onDownload: () => void;
  onDelete: () => void;
  onCancelActive: () => void;
  onCancelQueued: () => void;
  onSetDefault: () => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.tierLabel}>{entry.tierLabel.toUpperCase()}</Text>
        <Text style={styles.size}>{formatBytes(entry.approxSizeBytes)}</Text>
      </View>
      <Text style={styles.name}>{entry.name}</Text>
      <Text style={styles.tradeoff}>{entry.tradeoff}</Text>

      {installed ? (
        isDefault ? (
          <Text style={styles.defaultBadge}>★ Default model for new chats</Text>
        ) : (
          <TouchableOpacity onPress={onSetDefault}>
            <Text style={styles.setDefaultLink}>Set as default for new chats</Text>
          </TouchableOpacity>
        )
      ) : null}

      {active ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(progressFraction * 100)}%` }]} />
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        {installed ? (
          <TouchableOpacity style={styles.outlineButtonFull} onPress={onDelete}>
            <Text style={styles.outlineButtonText}>Delete</Text>
          </TouchableOpacity>
        ) : active ? (
          <>
            <View style={[styles.primaryButton, styles.primaryButtonDisabled]}>
              <Text style={styles.primaryButtonText}>
                Downloading… {Math.round(progressFraction * 100)}%
              </Text>
            </View>
            <TouchableOpacity style={styles.outlineButton} onPress={onCancelActive}>
              <Text style={styles.outlineButtonText}>Cancel</Text>
            </TouchableOpacity>
          </>
        ) : queued ? (
          <>
            <View style={styles.queuedButton}>
              <Text style={styles.queuedButtonText}>Queued — up next</Text>
            </View>
            <TouchableOpacity style={styles.outlineButtonNeutral} onPress={onCancelQueued}>
              <Text style={styles.outlineButtonNeutralText}>Remove</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.primaryButton} onPress={onDownload}>
            <Text style={styles.primaryButtonText}>Download</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginHorizontal: 12,
    marginVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  tierLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#2F6FED',
  },
  size: {
    fontSize: 12,
    color: '#6B7280',
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 4,
  },
  tradeoff: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
    marginBottom: 10,
  },
  defaultBadge: {
    fontSize: 12,
    color: '#2F6FED',
    fontWeight: '600',
    marginBottom: 10,
  },
  setDefaultLink: {
    fontSize: 12,
    color: '#6B7280',
    textDecorationLine: 'underline',
    marginBottom: 10,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#2F6FED',
  },
  actionsRow: {
    flexDirection: 'row',
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2F6FED',
    alignItems: 'center',
  },
  primaryButtonDisabled: {
    backgroundColor: '#A9C1F5',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  queuedButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
  },
  queuedButtonText: {
    color: '#6B7280',
    fontWeight: '600',
    fontSize: 14,
  },
  outlineButton: {
    marginLeft: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#EF4444',
  },
  outlineButtonFull: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#EF4444',
    alignItems: 'center',
  },
  outlineButtonText: {
    color: '#EF4444',
    fontWeight: '600',
    fontSize: 14,
  },
  outlineButtonNeutral: {
    marginLeft: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#9CA3AF',
  },
  outlineButtonNeutralText: {
    color: '#6B7280',
    fontWeight: '600',
    fontSize: 14,
  },
});
