import 'package:flutter/material.dart';

class MessageInput extends StatefulWidget {
  const MessageInput({
    super.key,
    required this.onSend,
    this.onTyping,
    this.enabled = true,
  });

  final ValueChanged<String> onSend;
  final ValueChanged<bool>? onTyping;
  final bool enabled;

  @override
  State<MessageInput> createState() => _MessageInputState();
}

class _MessageInputState extends State<MessageInput> {
  final TextEditingController _controller = TextEditingController();
  final FocusNode _focusNode = FocusNode();

  void _sendMessage() {
    if (!widget.enabled) return;
    final text = _controller.text.trim();
    if (text.isEmpty) return;

    widget.onSend(text);
    _controller.clear();
    widget.onTyping?.call(false);
    setState(() {});
  }

  Future<void> _showEmojiPicker() async {
    final emoji = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: GridView.count(
          shrinkWrap: true,
          crossAxisCount: 6,
          padding: const EdgeInsets.all(16),
          children: [
            for (final value in const [
              '😊', '😀', '😂', '😍', '👍', '🙏',
              '🎉', '❤️  ', '🏠', '✅', '🤝', '📍',
            ])
              TextButton(
                onPressed: () => Navigator.pop(context, value),
                child: Text(value, style: const TextStyle(fontSize: 28)),
              ),
          ],
        ),
      ),
    );
    if (emoji == null) return;
    _controller.text += emoji;
    _controller.selection = TextSelection.collapsed(
      offset: _controller.text.length,
    );
    _focusNode.requestFocus();
    setState(() {});
  }

  @override
  void dispose() {
    _controller.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final hasText = _controller.text.trim().isNotEmpty;

    return SafeArea(
      top: false,
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: Theme.of(context).scaffoldBackgroundColor,
          boxShadow: const [BoxShadow(blurRadius: 4, color: Colors.black12)],
        ),
        child: Row(
          children: [
            IconButton(
              onPressed: widget.enabled ? _showEmojiPicker : null,
              icon: const Icon(Icons.emoji_emotions_outlined),
            ),
            Expanded(
              child: TextField(
                enabled: widget.enabled,
                controller: _controller,
                focusNode: _focusNode,
                minLines: 1,
                maxLines: 5,
                textCapitalization: TextCapitalization.sentences,
                onChanged: (value) {
                  widget.onTyping?.call(value.trim().isNotEmpty);
                  setState(() {});
                },
                onSubmitted: (_) => _sendMessage(),
                decoration: InputDecoration(
                  hintText: 'Type a message...',
                  filled: true,
                  fillColor: Colors.grey.shade100,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(30),
                    borderSide: BorderSide.none,
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 18,
                    vertical: 14,
                  ),
                ),
              ),
            ),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 250),
              child: hasText
                  ? FloatingActionButton.small(
                      key: const ValueKey('send'),
                      elevation: 0,
                      onPressed: widget.enabled ? _sendMessage : null,
                      child: const Icon(Icons.send),
                    )
                  : const SizedBox(
                      key: ValueKey('no-send'),
                      width: 48,
                      height: 48,
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
