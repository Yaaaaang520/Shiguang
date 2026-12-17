import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

// Android supplies an initial route. The Windows runner forwards argv.
bool sessionsOnly = false;

Future<void> notifyShiguang(String title) async {
  try {
    final label = title.trim().isEmpty ? 'Codex 会话' : title.trim();
    final text = String.fromCharCodes(label.runes.take(120));
    if (Platform.isAndroid) {
      await const MethodChannel('shiguang/reminders').invokeMethod('completed', text);
    } else if (Platform.isWindows) {
      final port = int.tryParse(Platform.environment['SHIGUANG_NOTICE_PORT'] ?? '');
      final marker = Platform.environment['SHIGUANG_NOTICE_ID'];
      if (port == null || marker == null) return;
      final loopback = InternetAddress.loopbackIPv4;
      final socket = await RawDatagramSocket.bind(loopback, 0);
      try {
        socket.send(utf8.encode(jsonEncode([marker, text])), loopback, port);
      } finally {
        socket.close();
      }
    }
  } catch (_) {
    // A missing native notification endpoint must not interrupt the event stream.
  }
}

const shiguangGradient = LinearGradient(
  begin: Alignment.bottomLeft,
  end: Alignment.topRight,
  colors: [Colors.white, Color(0xffdedee0), Color(0xff58585d), Colors.black],
  stops: [0, .34, .72, 1],
);

class ShiguangMark extends StatelessWidget {
  const ShiguangMark({super.key, this.size = 48, this.tile = true});
  final double size;
  final bool tile;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    padding: EdgeInsets.all(tile ? size * .12 : 0),
    decoration: tile
        ? BoxDecoration(
            color: const Color(0xff6444c4),
            borderRadius: BorderRadius.circular(size * .24),
          )
        : null,
    child: CustomPaint(painter: _Book()),
  );
}

class _Book extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 64, size.height / 64);
    final pages = Path()
      ..moveTo(32, 21)
      ..quadraticBezierTo(21, 15, 5, 16)
      ..lineTo(5, 50)
      ..quadraticBezierTo(21, 49, 32, 56)
      ..quadraticBezierTo(43, 49, 59, 50)
      ..lineTo(59, 16)
      ..quadraticBezierTo(43, 15, 32, 21)
      ..lineTo(32, 56);
    canvas.drawPath(
      pages,
      Paint()
        ..color = Colors.white
        ..strokeWidth = 3.5
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
    final star = Path()
      ..moveTo(47, 3)
      ..lineTo(50, 9)
      ..lineTo(56, 12)
      ..lineTo(50, 15)
      ..lineTo(47, 22)
      ..lineTo(44, 15)
      ..lineTo(38, 12)
      ..lineTo(44, 9)
      ..close();
    canvas.drawPath(star, Paint()..color = const Color(0xfff9d78f));
  }

  @override
  bool shouldRepaint(_Book oldDelegate) => false;
}

class SessionSurface extends StatelessWidget {
  const SessionSurface({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(gradient: shiguangGradient),
    child: Material(
      color: Theme.of(context).colorScheme.surface.withValues(alpha: .91),
      child: child,
    ),
  );
}

class SessionActions extends StatelessWidget {
  const SessionActions({super.key, required this.onNew, required this.onMore});
  final VoidCallback? onNew;
  final VoidCallback onMore;

  @override
  Widget build(BuildContext context) => SafeArea(
    top: false,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          IconButton(
            tooltip: '返回拾光',
            icon: const Icon(Icons.arrow_back_rounded),
            onPressed: SystemNavigator.pop,
          ),
          Flexible(
            child: FilledButton.icon(
              onPressed: onNew,
              icon: const Icon(Icons.add),
              label: const Text('新建会话', overflow: TextOverflow.ellipsis),
            ),
          ),
          IconButton(
            tooltip: '更多功能',
            icon: const Icon(Icons.more_horiz),
            onPressed: onMore,
          ),
        ],
      ),
    ),
  );
}
