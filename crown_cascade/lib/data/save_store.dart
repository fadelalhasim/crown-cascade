import 'package:shared_preferences/shared_preferences.dart';

/// Where the single save document lives.
abstract class SaveStore {
  String? read();
  Future<void> write(String data);
}

/// The save document as one string in shared_preferences.
class PrefsSaveStore implements SaveStore {
  PrefsSaveStore._(this._prefs);

  static const key = 'crown_cascade_save';

  final SharedPreferences _prefs;

  static Future<PrefsSaveStore> open() async => PrefsSaveStore._(await SharedPreferences.getInstance());

  @override
  String? read() {
    try {
      return _prefs.getString(key);
    } catch (_) {
      return null; // a value of the wrong type counts as no save
    }
  }

  @override
  Future<void> write(String data) => _prefs.setString(key, data);
}
