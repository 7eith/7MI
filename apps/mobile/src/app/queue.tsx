import { X } from 'lucide-react-native';
import { FlatList, Pressable, StyleSheet } from 'react-native';

import { Panel } from '../components/Panel';
import { Row } from '../components/Row';
import { Empty } from '../components/Screen';
import { LcdText } from '../components/surfaces';
import { duration, join } from '../lib/format';
import { t } from '../lib/i18n';
import { usePlayer } from '../lib/player';
import { useTheme } from '../lib/theme';

const ROW = 64;

export default function QueueScreen() {
  const { queue, index, jumpTo, removeAt } = usePlayer();
  const { tint } = useTheme();
  return (
    <Panel title={t('queue')}>
      <FlatList
        data={queue}
        keyExtractor={(track, position) => `${track.id}-${position}`}
        initialScrollIndex={queue.length > 0 ? Math.max(0, index - 1) : undefined}
        getItemLayout={(_, position) => ({ length: ROW, offset: ROW * position, index: position })}
        renderItem={({ item, index: position }) => (
          <Row
            title={item.title}
            detail={join(item.artist, duration(item.duration))}
            active={position === index}
            lead={
              <LcdText face="lcd" size={24} tone={position === index ? 'bright' : 'soft'} style={styles.number}>
                {String(position + 1).padStart(2, '0')}
              </LcdText>
            }
            onPress={() => jumpTo(position)}
          >
            {position === index ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('removeFromQueue')} : ${item.title}`}
                onPress={() => removeAt(position)}
                style={styles.remove}
              >
                <X size={20} color={tint} />
              </Pressable>
            )}
          </Row>
        )}
        ListEmptyComponent={<Empty text={t('queueEmpty')} />}
      />
    </Panel>
  );
}

const styles = StyleSheet.create({
  number: { width: 36 },
  remove: { width: 52, height: 56, alignItems: 'center', justifyContent: 'center' },
});
