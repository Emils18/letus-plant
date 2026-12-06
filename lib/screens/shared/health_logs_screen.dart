import 'package:flutter/material.dart';
import 'scan_session_report_screen.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class HealthLogsScreen extends StatefulWidget {
  const HealthLogsScreen({
    super.key,
    this.farmerId,
    this.productName,
    this.readOnlyBuyer = false,
    this.title,
  });

  final String? farmerId;
  final String? productName;
  final bool readOnlyBuyer;
  final String? title;

  @override
  State<HealthLogsScreen> createState() =>
      _HealthLogsScreenState();
}

class _HealthLogsScreenState
    extends State<HealthLogsScreen> {
  final SupabaseClient _supabase =
      Supabase.instance.client;

  bool _loading = true;
  String _view = 'home';
  bool _showAll = false;

  List<Map<String, dynamic>>
      _logs = [];

  List<Map<String, dynamic>> _sessions = [];

  double _percent(int count) => _logs.isEmpty ? 0 : count / _logs.length * 100;

  @override
  void initState() {
    super.initState();

    _loadHealthLogs();
  }

  Future<void>
      _loadHealthLogs() async {
    if (!mounted) return;

    setState(() {
      _loading = true;
    });

    try {
      final user =
          _supabase.auth.currentUser;

      if (user == null) {
        throw Exception(
          'No logged-in user.',
        );
      }

      dynamic query =
          _supabase
              .from(
                'diagnostic_logs',
              )
              .select('*');

      if (widget.readOnlyBuyer &&
          widget.farmerId != null) {
        query = query.eq(
          'user_id',
          widget.farmerId!,
        );
      }
      else {
        query = query.eq(
          'user_id',
          user.id,
        );
      }

      final dynamic data =
          await query.order(
        'created_at',
        ascending: false,
      );

      final String recordOwnerId =
          widget.readOnlyBuyer && widget.farmerId != null
          ? widget.farmerId!
          : user.id;
      dynamic sessionData = <dynamic>[];
      try {
        sessionData = await _supabase
            .from('scan_sessions')
            .select('id, started_at, completed_at, status')
            .eq('user_id', recordOwnerId)
            .order('started_at', ascending: false);
      } catch (_) {
        sessionData = <dynamic>[];
      }

      if (!mounted) return;

      setState(() {
        _logs =
            List<Map<String, dynamic>>
                .from(
          data as List,
        );
        _sessions = List<Map<String, dynamic>>.from(sessionData as List);
      });
    } catch (error) {
      if (mounted) {
        _showSnack(
          'Failed to load health logs: $error',
          isError: true,
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
        });
      }
    }
  }

  String _getText(
    Map<String, dynamic> log,
    List<String> keys,
    String fallback,
  ) {
    for (final String key
        in keys) {
      final dynamic value =
          log[key];

      if (value != null &&
          value
              .toString()
              .trim()
              .isNotEmpty) {
        return value.toString();
      }
    }

    return fallback;
  }

  String _getDiseaseName(
    Map<String, dynamic> log,
  ) {
    return _getText(
      log,
      [
        'disease_name',
        'result',
        'disease',
        'label',
      ],
      'Unknown Result',
    ).replaceAll(
      '_',
      ' ',
    );
  }

  String _getConfidence(
    Map<String, dynamic> log,
  ) {
    final dynamic raw =
        log['confidence_score'] ??
            log['confidence'] ??
            log['score'];

    if (raw == null) {
      return 'N/A';
    }

    final double? value =
        double.tryParse(
      raw.toString(),
    );

    if (value == null) {
      return raw.toString();
    }

    if (value <= 1) {
      return '${(value * 100).toStringAsFixed(1)}%';
    }

    return '${value.toStringAsFixed(1)}%';
  }

  String _getTemperature(
    Map<String, dynamic> log,
  ) {
    final dynamic raw =
        log['temperature'] ??
            log['temp'];

    if (raw == null) {
      return 'N/A';
    }

    final double? value =
        double.tryParse(
      raw.toString(),
    );

    if (value == null) {
      return raw.toString();
    }

    return '${value.toStringAsFixed(1)}°C';
  }

  String _getDate(
    Map<String, dynamic> log,
  ) {
    final dynamic raw =
        log['captured_at'] ??
            log['created_at'];

    if (raw == null) {
      return 'No date';
    }

    final DateTime? parsed =
        DateTime.tryParse(
      raw.toString(),
    );

    if (parsed == null) {
      return raw.toString();
    }

    final DateTime local =
        parsed.toLocal();

    return '${local.month}/${local.day}/${local.year} • '
        '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
  }

  String _getPathogen(
    String diseaseName,
  ) {
    final String value =
        diseaseName
            .toLowerCase()
            .replaceAll(
              '_',
              ' ',
            )
            .trim();

    if (value ==
        'downy mildew') {
      return 'Bremia lactucae';
    }

    if (value ==
        'powdery mildew') {
      return 'Erysiphe cichoracearum';
    }

    if (value ==
            'septoria blight' ||
        value ==
            'septoria leaf spot') {
      return 'Septoria lactucae';
    }

    if (value.contains(
      'healthy',
    )) {
      return 'No pathogen detected';
    }

    return 'N/A';
  }

  bool _isHealthy(
    String diseaseName,
  ) {
    final String value =
        diseaseName.toLowerCase();

    return value.contains(
          'healthy',
        ) ||
        value.contains(
          'none',
        ) ||
        value.contains(
          'no disease',
        );
  }

  bool _isUnknown(
    String diseaseName,
  ) {
    final String value =
        diseaseName.toLowerCase();

    return value.contains(
          'unknown',
        ) ||
        value.contains(
          'out of scope',
        );
  }

  bool _isDemo(
    Map<String, dynamic> log,
  ) {
    return log['device_id']
            ?.toString()
            .toUpperCase() ==
        'DEMO_MODE';
  }

  Color _statusColor(
    String diseaseName,
  ) {
    final String value =
        diseaseName
            .toLowerCase()
            .replaceAll(
              '_',
              ' ',
            );

    if (_isHealthy(
      diseaseName,
    )) {
      return const Color(
        0xFF5DBB63,
      );
    }

    if (value.contains(
      'downy mildew',
    )) {
      return Colors.redAccent;
    }

    if (value.contains(
      'powdery mildew',
    )) {
      return Colors.orangeAccent;
    }

    if (value.contains(
      'septoria',
    )) {
      return Colors.deepOrange;
    }

    return Colors.grey;
  }

  int get _healthyCount =>
      _logs
          .where(
            (
              Map<String, dynamic>
                  log,
            ) =>
                _isHealthy(
              _getDiseaseName(
                log,
              ),
            ),
          )
          .length;

  int get _riskCount =>
      _logs.length -
      _healthyCount;


      Map<String, List<Map<String, dynamic>>> get _sessionGroups {
  final Map<String, List<Map<String, dynamic>>> groups = {};

  for (final log in _logs) {
    final String sessionId =
        log['scan_session_id']?.toString().trim() ?? '';

    if (sessionId.isEmpty) {
      continue;
    }

    groups.putIfAbsent(
      sessionId,
      () => <Map<String, dynamic>>[],
    );

    groups[sessionId]!.add(log);
  }

  return groups;
}

List<Map<String, dynamic>> get _legacyLogs {
  return _logs.where((log) {
    final String sessionId =
        log['scan_session_id']?.toString().trim() ?? '';

    return sessionId.isEmpty;
  }).toList();
}

String _normalizeDisease(String value) {
  return value
      .toLowerCase()
      .replaceAll('_', ' ')
      .trim();
}

int _sessionDiseaseCount(
  List<Map<String, dynamic>> logs,
  String target,
) {
  final String normalizedTarget =
      _normalizeDisease(target);

  return logs.where((log) {
    final String disease =
        _normalizeDisease(
      _getDiseaseName(log),
    );

    if (normalizedTarget == 'septoria blight') {
      return disease == 'septoria blight' ||
          disease == 'septoria leaf spot';
    }

    return disease == normalizedTarget;
  }).length;
}

  void _showSnack(
    String message, {
    bool isError = false,
  }) {
    if (!mounted) return;

    ScaffoldMessenger.of(
      context,
    ).showSnackBar(
      SnackBar(
        backgroundColor:
            isError
                ? Colors.red
                : const Color(
                    0xFF2F6B3B,
                  ),
        content: Text(
          message,
          style:
              const TextStyle(
            fontWeight:
                FontWeight.bold,
            fontSize: 15,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(
    BuildContext context,
  ) {
    final String title =
        widget.title ??
            (
              widget.readOnlyBuyer
                  ? 'Product Health Logs'
                  : 'Scan History Logs'
            );

    return Scaffold(
      backgroundColor:
          const Color(
        0xFFF6FBF7,
      ),
      appBar: AppBar(
        backgroundColor:
            const Color(
          0xFFF6FBF7,
        ),
        elevation: 0,
        title: Text(
          title,
          style:
              const TextStyle(
            fontWeight:
                FontWeight.w900,
            fontSize: 25,
            color: Color(
              0xFF1E2A1F,
            ),
          ),
        ),
        iconTheme:
            const IconThemeData(
          color: Color(
            0xFF1E2A1F,
          ),
          size: 30,
        ),
        actions: [
          IconButton(
            onPressed:
                _loading
                    ? null
                    : _loadHealthLogs,
            icon: const Icon(
              Icons.refresh_rounded,
              color: Color(
                0xFF2F6B3B,
              ),
              size: 30,
            ),
          ),
        ],
      ),
      body: RefreshIndicator(
        color: const Color(
          0xFF2F6B3B,
        ),
        onRefresh:
            _loadHealthLogs,
        child: _loading
            ? const Center(
                child:
                    CircularProgressIndicator(
                  color: Color(
                    0xFF2F6B3B,
                  ),
                ),
              )
            : ListView(
                physics:
                    const AlwaysScrollableScrollPhysics(),
                padding:
                    const EdgeInsets.all(
                  18,
                ),
                children: [
                  if (_view != 'home')
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        onPressed: () => setState(() { _view = 'home'; _showAll = false; }),
                        icon: const Icon(Icons.arrow_back_rounded),
                        label: const Text('All reports'),
                      ),
                    ),
                  if (_view == 'home') ...[
                    _reportChoice(
                      'Overall Health Report',
                      'Health summary, disease breakdown, and confidence for all saved scans.',
                      '${_logs.length} lettuce scanned',
                      Icons.eco_rounded,
                      () => setState(() => _view = 'overall'),
                      primary: true,
                    ),
                    _reportChoice(
                      'Session Reports',
                      'Open a specific session or an individual scan saved without a session.',
                      '${_sessionGroups.length + _legacyLogs.length} reports',
                      Icons.calendar_month_rounded,
                      () => setState(() => _view = 'sessions'),
                    ),
                    const Padding(
                      padding: EdgeInsets.only(top: 8, bottom: 16),
                      child: Text('AI image results are guidance and cannot guarantee food safety.', style: TextStyle(fontSize: 13, color: Color(0xFF68736A))),
                    ),
                  ],
                  if (widget.productName !=
                      null) ...[
                    Container(
                      width:
                          double.infinity,
                      padding:
                          const EdgeInsets.all(
                        16,
                      ),
                      decoration:
                          BoxDecoration(
                        color:
                            Colors.white,
                        borderRadius:
                            BorderRadius
                                .circular(
                          18,
                        ),
                      ),
                      child: Text(
                        'Crop: ${widget.productName}',
                        style:
                            const TextStyle(
                          fontWeight:
                              FontWeight
                                  .w800,
                          color:
                              Color(
                            0xFF2F6B3B,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(
                      height: 16,
                    ),
                  ],

                  if (_view == 'overall') Row(
                    children: [
                      Expanded(
                        child:
                            _summaryCard(
                          'Total',
                          _logs.length
                              .toString(),
                          Icons
                              .history_rounded,
                        ),
                      ),
                      const SizedBox(
                        width: 10,
                      ),
                      Expanded(
                        child:
                            _summaryCard(
                          'Healthy - ${_percent(_healthyCount).toStringAsFixed(1)}%',
                          _healthyCount
                              .toString(),
                          Icons
                              .verified_rounded,
                        ),
                      ),
                      const SizedBox(
                        width: 10,
                      ),
                      Expanded(
                        child:
                            _summaryCard(
                          'At risk - ${_percent(_riskCount).toStringAsFixed(1)}%',
                          _riskCount
                              .toString(),
                          Icons
                              .warning_rounded,
                        ),
                      ),
                    ],
                  ),

                  const SizedBox(
                    height: 24,
                  ),

                  if (_view == 'overall') ...[
                    Container(
                      padding: const EdgeInsets.all(18),
                      margin: const EdgeInsets.only(bottom: 14),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        const Text('Disease Breakdown', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
                        const SizedBox(height: 6),
                        Text('Average AI confidence: ${_averageConfidence(_logs)}', style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF2F6B3B))),
                        const SizedBox(height: 12),
                        for (final item in <(String, String)>[('Downy Mildew','Downy Mildew'), ('Powdery Mildew','Powdery Mildew'), ('Septoria Blight','Septoria Blight')])
                          _diseaseSummary(item.$1, _sessionDiseaseCount(_logs, item.$2)),
                        Text(_logs.isEmpty ? 'No saved lettuce scans yet.' : _riskCount == 0 ? 'All saved scans were classified as healthy. Inspect each lettuce before selling.' : '$_riskCount of ${_logs.length} scans need closer inspection. Review the individual report for each affected lettuce.', style: const TextStyle(fontSize: 15, height: 1.5)),
                        const SizedBox(height: 12),
                        const Text('Continue routine crop checks. Use the saved disease guidance to manage affected plants. AI image classification is not a food-safety certificate.', style: TextStyle(fontSize: 14, height: 1.5, color: Color(0xFF68736A))),
                        const SizedBox(height: 12),
                        SizedBox(width: double.infinity, height: 52, child: ElevatedButton(onPressed: () => setState(() => _showAll = !_showAll), child: Text(_showAll ? 'Hide Scanned Lettuces' : 'View All Scanned Lettuces'))),
                      ]),
                    ),
                    if (_showAll) ..._logs.map(_buildLogCard),
                  ],
                  if (_view == 'sessions' && _logs.isEmpty)
                    Container(
                      padding:
                          const EdgeInsets.all(
                        38,
                      ),
                      decoration:
                          BoxDecoration(
                        color:
                            Colors.white,
                        borderRadius:
                            BorderRadius
                                .circular(
                          28,
                        ),
                      ),
                      child:
                          const Column(
                        children: [
                          Icon(
                            Icons
                                .eco_rounded,
                            size: 80,
                            color:
                                Colors.grey,
                          ),
                          SizedBox(
                            height: 18,
                          ),
                          Text(
                            'No health logs yet.',
                            textAlign:
                                TextAlign
                                    .center,
                            style:
                                TextStyle(
                              fontSize:
                                  22,
                              fontWeight:
                                  FontWeight
                                      .w900,
                            ),
                          ),
                          SizedBox(
                            height: 10,
                          ),
                          Text(
                            'Real lettuce AI scan records will appear here after Use Photo completes successfully.',
                            textAlign:
                                TextAlign
                                    .center,
                            style:
                                TextStyle(
                              fontSize:
                                  15,
                              height:
                                  1.5,
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (_view == 'sessions' &&
    _sessionGroups.isNotEmpty) ...[
  const Text(
    'Previous Scan Sessions',
    style: TextStyle(
      fontSize: 22,
      fontWeight: FontWeight.w900,
      color: Color(0xFF1E2A1F),
    ),
  ),

  const SizedBox(height: 14),

  ..._sessionGroups.entries.map(
    (entry) => _buildSessionCard(
      entry.key,
      entry.value,
    ),
  ),

  if (_legacyLogs.isNotEmpty) ...[
    const SizedBox(height: 12),
    const Text(
      'Older / Individual Scans',
      style: TextStyle(
        fontSize: 20,
        fontWeight: FontWeight.w900,
        color: Color(0xFF1E2A1F),
      ),
    ),
    const SizedBox(height: 14),
  ],
],

if (_view == 'sessions') ..._legacyLogs.map(
  _buildLogCard,
),
                  if (_view == 'sessions' && _sessionGroups.isEmpty && _legacyLogs.isEmpty)
                    const Padding(padding: EdgeInsets.all(20), child: Text('No saved session or individual scan reports yet.', textAlign: TextAlign.center)),
                ],
              ),
      ),
    );
  }

  String _averageConfidence(List<Map<String, dynamic>> logs) {
    final values = logs.map((log) {
      final raw = log['confidence_score'] ?? log['confidence'] ?? log['score'];
      if (raw == null) return null;
      final text = raw.toString().trim();
      final value = double.tryParse(text.replaceAll('%', ''));
      if (value == null || !value.isFinite || value < 0 || value > 100) return null;
      return value <= 1 && !text.endsWith('%') ? value * 100 : value;
    }).whereType<double>().toList();
    if (values.isEmpty) return 'Not available';
    return '${(values.reduce((a, b) => a + b) / values.length).toStringAsFixed(1)}%';
  }
  Widget _summaryCard(
    String label,
    String value,
    IconData icon,
  ) {
    return Container(
      constraints:
          const BoxConstraints(
        minHeight: 136,
      ),
      padding:
          const EdgeInsets.symmetric(
        horizontal: 12,
        vertical: 18,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius:
            BorderRadius.circular(
          22,
        ),
      ),
      child: Column(
        mainAxisAlignment:
            MainAxisAlignment
                .center,
        children: [
          Icon(
            icon,
            color:
                const Color(
              0xFF2F6B3B,
            ),
            size: 30,
          ),
          const SizedBox(
            height: 10,
          ),
          Text(
            value,
            style:
                const TextStyle(
              fontSize: 28,
              fontWeight:
                  FontWeight.w900,
              color: Color(
                0xFF1E2A1F,
              ),
            ),
          ),
          const SizedBox(
            height: 4,
          ),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              label,
              maxLines: 1,
              style:
                  const TextStyle(
                fontSize: 14,
                fontWeight:
                    FontWeight.w700,
                color: Colors.grey,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _reportChoice(String title, String subtitle, String count, IconData icon, VoidCallback onTap, {bool primary = false}) {
    final Color foreground = primary ? Colors.white : const Color(0xFF1E2A1F);
    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      color: primary ? const Color(0xFF2F6B3B) : Colors.white,
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24), side: BorderSide(color: const Color(0xFF5DBB63).withValues(alpha: .25))),
      child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(24), child: Padding(padding: const EdgeInsets.all(22), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 34, color: foreground),
        const SizedBox(height: 12),
        Text(title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: foreground)),
        const SizedBox(height: 6),
        Text(subtitle, style: TextStyle(fontSize: 15, height: 1.45, color: primary ? Colors.white.withValues(alpha: .9) : const Color(0xFF68736A))),
        const SizedBox(height: 12),
        Text('$count   →', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: foreground)),
      ]))),
    );
  }

  Widget _diseaseSummary(String name, int count) {
    final double progress = _logs.isEmpty ? 0 : count / _logs.length;
    return Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Column(children: [
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(name, style: const TextStyle(fontWeight: FontWeight.w700)), Text('$count', style: const TextStyle(fontWeight: FontWeight.w900))]),
      const SizedBox(height: 6),
      ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: progress, minHeight: 8, backgroundColor: const Color(0xFFEAF4EB), color: const Color(0xFF5DBB63))),
    ]));
  }




Future<void> _openSessionReport(
  String sessionId,
  List<Map<String, dynamic>> logs,
) async {
  if (logs.isEmpty) {
    return;
  }

  final List<Map<String, dynamic>> reportLogs =
      List<Map<String, dynamic>>.from(
    logs,
  );

  DateTime readDate(
    Map<String, dynamic> log,
  ) {
    final dynamic raw =
        log['captured_at'] ??
        log['created_at'];

    return DateTime.tryParse(
          raw?.toString() ?? '',
        ) ??
        DateTime.now();
  }

  reportLogs.sort(
    (a, b) => readDate(a).compareTo(
      readDate(b),
    ),
  );

  final metadataList = _sessions.where((session) => session['id'].toString() == sessionId).toList();
  final metadata = metadataList.isEmpty ? null : metadataList.first;
  final DateTime? startedAt = DateTime.tryParse((metadata?['started_at'] ?? '').toString());
  final DateTime? completedAt = DateTime.tryParse((metadata?['completed_at'] ?? '').toString());

  await Navigator.push(
    context,
    MaterialPageRoute(
      builder: (_) =>
          ScanSessionReportScreen(
        scans: reportLogs,
        startedAt: startedAt,
        completedAt: completedAt,
        historyMode: true,
      ),
    ),
  );
}






Widget _buildSessionCard(
  String sessionId,
  List<Map<String, dynamic>> logs,
) {
  final int healthy =
      _sessionDiseaseCount(logs, 'Healthy');

  final int downy =
      _sessionDiseaseCount(logs, 'Downy Mildew');

  final int powdery =
      _sessionDiseaseCount(logs, 'Powdery Mildew');

  final int septoria =
      _sessionDiseaseCount(logs, 'Septoria Blight');

  final sessionMetaList = _sessions.where((session) => session['id'].toString() == sessionId).toList();
  final sessionMeta = sessionMetaList.isEmpty ? null : sessionMetaList.first;
  final sessionStart = DateTime.tryParse((sessionMeta?['started_at'] ?? '').toString());
  final String date = sessionStart == null ? 'Session date not recorded' : _getDate({'captured_at': sessionStart.toIso8601String()});

  return Container(
    margin: const EdgeInsets.only(bottom: 18),
    padding: const EdgeInsets.all(22),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(26),
      border: Border.all(
        color: const Color(0xFF5DBB63)
            .withValues(alpha: 0.25),
      ),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Container(
              height: 50,
              width: 50,
              decoration: BoxDecoration(
                color: const Color(0xFFE8F3EA),
                borderRadius:
                    BorderRadius.circular(16),
              ),
              child: const Icon(
                Icons.analytics_rounded,
                color: Color(0xFF2F6B3B),
                size: 30,
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment:
                    CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Scan Session Report',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF1E2A1F),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    date,
                    style: const TextStyle(
                      color: Colors.grey,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),

        const SizedBox(height: 18),

        _infoRow(
          'Total Lettuce',
          logs.length.toString(),
        ),

        _infoRow(
          'Healthy',
          healthy.toString(),
        ),

        _infoRow(
          'Downy',
          downy.toString(),
        ),

        _infoRow(
          'Powdery',
          powdery.toString(),
        ),

        _infoRow(
          'Septoria',
          septoria.toString(),
        ),
        _infoRow('Average AI confidence', _averageConfidence(logs)),

        const SizedBox(height: 12),

        SizedBox(
          width: double.infinity,
          height: 52,
          child: ElevatedButton.icon(
            onPressed: () {
              _openSessionReport(
                sessionId,
                logs,
              );
            },
            icon: const Icon(
              Icons.description_rounded,
            ),
            label: const Text(
              'View Full Report',
              style: TextStyle(
                fontWeight: FontWeight.w900,
              ),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor:
                  const Color(0xFF2F6B3B),
              foregroundColor: Colors.white,
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius:
                    BorderRadius.circular(18),
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

  Widget _buildLogCard(
    Map<String, dynamic> log,
  ) {
    final String diseaseName =
        _getDiseaseName(
      log,
    );

    final String confidence =
        _getConfidence(
      log,
    );

    final String temperature =
        _getTemperature(
      log,
    );

    final String weather =
        _getText(
      log,
      [
        'weather_condition',
        'weather',
      ],
      'N/A',
    );

    final String location =
        _getText(
      log,
      [
        'location',
      ],
      'N/A',
    );

    final String device =
        _getText(
      log,
      [
        'device_id',
      ],
      'Unknown device',
    );

    final String date =
        _getDate(
      log,
    );

    final String pathogen =
        _getPathogen(
      diseaseName,
    );

    final Color color =
        _statusColor(
      diseaseName,
    );

    final bool demo =
        _isDemo(
      log,
    );

    final bool unknown =
        _isUnknown(
      diseaseName,
    );

    return Container(
      margin:
          const EdgeInsets.only(
        bottom: 18,
      ),
      padding:
          const EdgeInsets.all(
        22,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius:
            BorderRadius.circular(
          26,
        ),
        border: Border.all(
          color: color.withValues(
            alpha: 0.18,
          ),
        ),
      ),
      child: Column(
        crossAxisAlignment:
            CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment:
                CrossAxisAlignment
                    .start,
            children: [
              Container(
                width: 50,
                height: 50,
                decoration:
                    BoxDecoration(
                  color:
                      color.withValues(
                    alpha: 0.10,
                  ),
                  borderRadius:
                      BorderRadius
                          .circular(
                    16,
                  ),
                ),
                child: Icon(
                  _isHealthy(
                    diseaseName,
                  )
                      ? Icons
                          .verified_rounded
                      : unknown
                          ? Icons
                              .help_outline_rounded
                          : Icons
                              .warning_amber_rounded,
                  color: color,
                  size: 30,
                ),
              ),

              const SizedBox(
                width: 14,
              ),

              Expanded(
                child: Column(
                  crossAxisAlignment:
                      CrossAxisAlignment
                          .start,
                  children: [
                    Text(
                      diseaseName,
                      style:
                          const TextStyle(
                        fontSize: 21,
                        fontWeight:
                            FontWeight
                                .w900,
                        color: Color(
                          0xFF1E2A1F,
                        ),
                      ),
                    ),
                    const SizedBox(
                      height: 5,
                    ),
                    Text(
                      date,
                      style:
                          const TextStyle(
                        fontSize: 14,
                        color:
                            Colors.grey,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),

          const SizedBox(
            height: 16,
          ),

          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _chip(
                demo
                    ? 'Demo / Legacy'
                    : 'AI Scan',
                demo
                    ? Colors.grey
                    : const Color(
                        0xFF2F6B3B,
                      ),
              ),
              _chip(
                device,
                const Color(
                  0xFF2F6B3B,
                ),
              ),
            ],
          ),

          const SizedBox(
            height: 18,
          ),

          _infoRow(
            'Confidence',
            confidence,
          ),

          if (pathogen !=
              'N/A')
            _infoRow(
              'Pathogen',
              pathogen,
            ),

          _infoRow(
            'Temperature',
            temperature,
          ),

          _infoRow(
            'Weather',
            weather,
          ),

          _infoRow(
            'Location',
            location,
          ),
        ],
      ),
    );
  }

  Widget _chip(
    String label,
    Color color,
  ) {
    return Container(
      padding:
          const EdgeInsets.symmetric(
        horizontal: 10,
        vertical: 6,
      ),
      decoration: BoxDecoration(
        color: color.withValues(
          alpha: 0.10,
        ),
        borderRadius:
            BorderRadius.circular(
          18,
        ),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontSize: 12,
          fontWeight:
              FontWeight.w800,
        ),
      ),
    );
  }

  Widget _infoRow(
    String label,
    String value,
  ) {
    return Padding(
      padding:
          const EdgeInsets.only(
        bottom: 8,
      ),
      child: Row(
        crossAxisAlignment:
            CrossAxisAlignment
                .start,
        children: [
          SizedBox(
            width: 112,
            child: Text(
              '$label:',
              style:
                  const TextStyle(
                fontSize: 15,
                fontWeight:
                    FontWeight.w800,
                color:
                    Colors.grey,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style:
                  const TextStyle(
                fontSize: 15,
                fontWeight:
                    FontWeight.w800,
                color: Color(
                  0xFF1E2A1F,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}










