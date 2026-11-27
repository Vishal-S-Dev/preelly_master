import React, { memo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { SearchUserResult } from '../../../types/search.types';
import { useAppTheme } from '../../hooks/useAppTheme';

interface Props {
  users: SearchUserResult[];
  onPressUser: (user: SearchUserResult) => void;
}

/** "People" matching the current search keyword — mirrors web's `GlobalSearchSections`
 * Agents row above the product grid on the search results page. */
export const SearchUsersSection = memo<Props>(({ users, onPressUser }) => {
  const theme = useAppTheme();

  if (users.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: theme.text }]}>People</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {users.map(user => (
          <Pressable
            key={user.id}
            style={[styles.pill, { backgroundColor: theme.card, borderColor: theme.subText + '22' }]}
            onPress={() => onPressUser(user)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${user.name}'s profile`}
          >
            {user.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: theme.subText + '22' }]}>
                <Icon name="account" size={18} color={theme.subText} />
              </View>
            )}
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {user.name}
            </Text>
            {user.isVerified ? (
              <Icon name="check-decagram" size={14} color={theme.primary} />
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
});

SearchUsersSection.displayName = 'SearchUsersSection';

const styles = StyleSheet.create({
  section: { marginBottom: 12 },
  title: {
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  row: {
    paddingHorizontal: 16,
    gap: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingRight: 14,
    paddingLeft: 6,
    maxWidth: 180,
  },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
