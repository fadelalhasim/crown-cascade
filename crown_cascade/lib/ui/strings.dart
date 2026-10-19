import '../logic/meta/booster_type.dart';

/// All user-facing text in one place so it is easy to translate.
class Strings {
  static const appTitle = 'Crown Cascade';
  static const moves = 'الحركات';
  static const score = 'النقاط';
  static const level = 'المستوى';
  static const restart = 'إعادة';
  static const menu = 'القائمة';
  static const play = 'العب!';
  static const cancel = 'إلغاء';
  static const ok = 'حسناً';
  static const goals = 'الأهداف';

  // map & meta
  static const lives = 'الأرواح';
  static const livesFull = 'ممتلئة';
  static const coins = 'العملات';
  static const shop = 'المتجر';
  static const settings = 'الإعدادات';
  static const debug = 'أدوات المطوّر';
  static const locked = 'مقفل';
  static String unlocksAt(int level) => 'يُفتح في المستوى $level';
  static const noLives = 'لا توجد أرواح!';
  static String nextLifeIn(String time) => 'روح جديدة بعد $time';
  static String refillLives(int price) => 'املأ الأرواح ($price 🪙)';
  static const preLevelBoosters = 'معززات قبل البدء';
  static const notEnoughCoins = 'العملات لا تكفي';
  static String buyPack(int pack, int price) => 'اشترِ $pack مقابل $price 🪙';
  static const bought = 'تم الشراء!';
  static const freeCoins = '+500 عملة (تجريبي، بدون دفع حقيقي)';
  static const shopNote = 'لا توجد مدفوعات حقيقية — هذا متجر تجريبي.';

  // level results
  static const won = 'أحسنت!';
  static const lost = 'نفدت الحركات!';
  static const bonus = 'مكافأة الحركات!';
  static const continueText = 'متابعة';
  static String extraMoves(int moves, int price) => '+$moves حركات ($price 🪙)';
  static const giveUp = 'استسلام (تخسر روحاً)';
  static String reward(int coins) => '+$coins 🪙';
  static const quitTitle = 'الخروج من المستوى؟';
  static const quitBody = 'ستخسر روحاً واحدة إذا خرجت الآن.';
  static const quit = 'اخرج';
  static const stay = 'تابع اللعب';
  static const paused = 'إيقاف مؤقت';
  static const tapTarget = 'اضغط على مربع لاستخدام المعزز';
  static const tapRow = 'اضغط على أي مربع في الصف';

  /// Praise for longer and longer chains.
  static const combo = ['رائع!', 'مذهل!', 'خرافي!'];
  static const showFps = 'إظهار عدد الإطارات (FPS)';

  // settings
  static const sound = 'المؤثرات الصوتية';
  static const music = 'الموسيقى';
  static const vibration = 'الاهتزاز';

  // debug
  static const resetProgress = 'إعادة ضبط التقدّم';
  static const resetConfirm = 'سيُحذف كل التقدّم والعملات والمعززات. متأكد؟';
  static const unlockAll = 'افتح كل المستويات';
  static const addCoins = '+1000 عملة';
  static const loseLife = 'اخسر روحاً';
  static const fillLives = 'املأ الأرواح مجاناً';
  static const debugOn = 'وضع التجربة';
  static const debugScenarios = 'لوحات المعززات';
  static const debugHelp = 'بدّل المعززين في الوسط لتجربة الدمج، أو اضغط على أي معزز لتفجيره.';

  static const loading = 'جارٍ التحميل…';
  static const levelErrors = 'في ملفات المستويات أخطاء:';

  static String boosterName(BoosterType b) => switch (b) {
    BoosterType.rocket => 'صاروخ',
    BoosterType.bomb => 'قنبلة',
    BoosterType.rainbow => 'قوس قزح',
    BoosterType.hammer => 'المطرقة',
    BoosterType.arrow => 'السهم',
    BoosterType.shuffle => 'الخلط',
  };

  static String boosterHelp(BoosterType b) => switch (b) {
    BoosterType.rocket => 'اختره قبل بدء المستوى، فيظهر صاروخ على اللوحة من البداية.',
    BoosterType.bomb => 'اختره قبل بدء المستوى، فتظهر قنبلة على اللوحة من البداية.',
    BoosterType.rainbow => 'اختره قبل بدء المستوى، فتظهر كرة قوس قزح على اللوحة من البداية.',
    BoosterType.hammer => 'أثناء اللعب: اضغط عليها ثم على أي مربع لتحطيم قطعة أو طبقة من عائق. لا تستهلك حركة.',
    BoosterType.arrow => 'أثناء اللعب: اضغط عليه ثم على أي مربع لتنظيف صفه بالكامل. لا يستهلك حركة.',
    BoosterType.shuffle => 'أثناء اللعب: يعيد ترتيب القطع على اللوحة. لا يستهلك حركة.',
  };

  static String newBooster(BoosterType b) => 'معزز جديد: ${boosterName(b)}';
}
