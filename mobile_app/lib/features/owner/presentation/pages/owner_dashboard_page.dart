import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../l10n/app_localizations.dart';
import '../../providers/owner_provider.dart';
import '../../../authentication/providers/authentication_provider.dart';

import '../widgets/dashboard_card.dart';

class OwnerDashboardPage extends ConsumerStatefulWidget {
  const OwnerDashboardPage({super.key});

  @override
  ConsumerState<OwnerDashboardPage> createState() => _OwnerDashboardPageState();
}

class _OwnerDashboardPageState extends ConsumerState<OwnerDashboardPage> {
  @override
  void initState() {
    super.initState();

    Future.microtask(() {
      ref.read(ownerProvider.notifier).loadDashboard();
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(ownerProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(context.tr('ownerDashboard')),
        actions: [
          IconButton(
            tooltip: 'Booking requests',
            onPressed: () => context.push('/owner/booking-requests'),
            icon: const Icon(Icons.book_online_outlined),
          ),
          IconButton(
            tooltip: 'Property enquiries',
            onPressed: () => context.push('/owner/property-enquiries'),
            icon: const Icon(Icons.mark_email_unread_outlined),
          ),
          IconButton(
            tooltip: 'YouTube connection',
            onPressed: () => context.push('/owner/social-media/youtube'),
            icon: const Icon(Icons.play_circle_outline),
          ),
          IconButton(
            tooltip: 'Add sale or lease listing',
            onPressed: () async {
              final created =
                  await context.push<bool>('/owner/add-marketplace-listing');
              if (created == true && mounted) {
                await ref.read(ownerProvider.notifier).refreshDashboard();
              }
            },
            icon: const Icon(Icons.real_estate_agent_outlined),
          ),
          PopupMenuButton<String>(
            tooltip: 'Notifications and activity',
            icon: const Icon(Icons.notifications_outlined),
            onSelected: (value) => context.push(value),
            itemBuilder: (_) => const [
              PopupMenuItem(
                value: '/notifications',
                child: Text('Notifications'),
              ),
              PopupMenuItem(
                value: '/owner/activity',
                child: Text('Recent activity'),
              ),
            ],
          ),
          IconButton(
            tooltip: context.tr('logout'),
            onPressed: () async {
              await ref.read(authenticationProvider).logout();
              if (context.mounted) context.go('/auth');
            },
            icon: const Icon(Icons.logout),
          ),
        ],
      ),

      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          final created = await context.push<bool>('/owner/add-property');
          if (created == true && mounted) {
            await ref.read(ownerProvider.notifier).refreshDashboard();
          }
        },
        tooltip: 'Create new property',
        icon: const Icon(Icons.add_home_work_outlined),
        label: const Text('New Property'),
      ),

      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: Theme.of(context).brightness == Brightness.dark
                ? const [Color(0xFF0A110E), Color(0xFF101A15), Color(0xFF0C1411)]
                : const [Color(0xFFEAF3FF), Color(0xFFF3F8F5), Color(0xFFFFF7EA)],
            stops: const [0, 0.58, 1],
          ),
        ),
        child: RefreshIndicator(
        onRefresh: () => ref.read(ownerProvider.notifier).refreshDashboard(),

        child: state.loading
            ? const Center(child: CircularProgressIndicator())
            : state.error != null
            ? ListView(
                children: [
                  const SizedBox(height: 120),

                  const Icon(Icons.error_outline, color: Colors.red, size: 70),

                  const SizedBox(height: 20),

                  Center(
                    child: Text(state.error!, textAlign: TextAlign.center),
                  ),
                ],
              )
            : LayoutBuilder(
                builder: (context, constraints) {
                  final useTwoColumns = constraints.maxWidth >= 600;

                  return ListView(
                    padding: const EdgeInsets.all(16),

                    children: [
                      if (useTwoColumns) ...[
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('properties'),
                                value: '${state.summary?.totalProperties ?? 0}',
                                icon: Icons.home_work,
                                onTap: () => context.push('/owner/properties'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('activeProperties'),
                                value:
                                    '${state.summary?.activeProperties ?? 0}',
                                icon: Icons.verified,
                                onTap: () => context.push('/owner/properties'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('pendingVisits'),
                                value: '${state.summary?.pendingVisits ?? 0}',
                                icon: Icons.event,
                                onTap: () =>
                                    context.push('/owner/visits'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('completedVisits'),
                                value: '${state.summary?.completedVisits ?? 0}',
                                icon: Icons.task_alt,
                                onTap: () => context.push('/owner/visits'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('propertyViews'),
                                value: '${state.summary?.totalViews ?? 0}',
                                icon: Icons.visibility,
                                onTap: () => context.push('/owner/analytics'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DashboardCard(
                                title: context.tr('favorites'),
                                value: '${state.summary?.totalFavorites ?? 0}',
                                icon: Icons.favorite,
                                onTap: () => context.push('/owner/analytics'),
                              ),
                            ),
                          ],
                        ),
                      ] else ...[
                        DashboardCard(
                          title: context.tr('properties'),
                          value: '${state.summary?.totalProperties ?? 0}',
                          icon: Icons.home_work,
                          onTap: () => context.push('/owner/properties'),
                        ),
                        const SizedBox(height: 12),
                        DashboardCard(
                          title: context.tr('activeProperties'),
                          value: '${state.summary?.activeProperties ?? 0}',
                          icon: Icons.verified,
                          onTap: () => context.push('/owner/properties'),
                        ),
                        const SizedBox(height: 12),
                        DashboardCard(
                          title: context.tr('pendingVisits'),
                          value: '${state.summary?.pendingVisits ?? 0}',
                          icon: Icons.event,
                          onTap: () => context.push('/owner/visits'),
                        ),
                        const SizedBox(height: 12),
                        DashboardCard(
                          title: context.tr('completedVisits'),
                          value: '${state.summary?.completedVisits ?? 0}',
                          icon: Icons.task_alt,
                          onTap: () => context.push('/owner/visits'),
                        ),
                        const SizedBox(height: 12),
                        DashboardCard(
                          title: context.tr('propertyViews'),
                          value: '${state.summary?.totalViews ?? 0}',
                          icon: Icons.visibility,
                          onTap: () => context.push('/owner/analytics'),
                        ),
                        const SizedBox(height: 12),
                        DashboardCard(
                          title: context.tr('favorites'),
                          value: '${state.summary?.totalFavorites ?? 0}',
                          icon: Icons.favorite,
                          onTap: () => context.push('/owner/analytics'),
                        ),
                      ],

                      const SizedBox(height: 24),

                      Text(
                        context.tr('recentActivity'),
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                        ),
                      ),

                      const SizedBox(height: 12),

                      if (state.activities.isEmpty)
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Center(
                              child: Text(context.tr('noRecentActivity')),
                            ),
                          ),
                        ),

                      ...state.activities.map(
                        (activity) => Card(
                          child: ListTile(
                            onTap: () => _openActivity(context, activity.type),
                            leading: const CircleAvatar(
                              child: Icon(Icons.history),
                            ),
                            title: Text(activity.title),
                            subtitle: Text(activity.description),
                            trailing: Text(
                              activity.type,
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
        ),
      ),
    );
  }

  void _openActivity(BuildContext context, String type) {
    final value = type.trim().toUpperCase();
    if (value.contains('VISIT')) {
      context.push('/owner/visits');
    } else if (value.contains('PROPERTY')) {
      context.push('/owner/properties');
    } else {
      context.push('/owner/analytics');
    }
  }
}
