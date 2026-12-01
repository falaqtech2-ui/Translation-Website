import { VideoSample } from '../types';

export const SAMPLE_VIDEOS: VideoSample[] = [
  {
    id: 'tears-of-steel',
    title: 'Tears of Steel (حوار سينمائي: ذكر + أنثى)',
    description: 'Actual spoken dialogue between Celia (Female - أنثى) and Thom (Male - ذكر), translated verbatim into Arabic with matching vocal tones.',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    duration: 52,
    segments: [
      {
        id: 'tos-0',
        start: 0.6,
        end: 5.5,
        sourceText: 'Celia... I came as soon as I received your transmission.',
        arabicText: 'سيليا... لقد جئت بمجرد أن استلمت إشارتك اللاسلكية.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.99,
        chunkIndex: 0,
        speakerType: 'male',
        speakerTone: 'عاطفي ومتلهف',
        voiceName: 'Fenrir'
      },
      {
        id: 'tos-1',
        start: 6.0,
        end: 9.8,
        sourceText: 'What are you doing here?',
        arabicText: 'ما الذي تفعله هنا؟',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.99,
        chunkIndex: 1,
        speakerType: 'female',
        speakerTone: 'مشدودة وحازمة',
        voiceName: 'Kore'
      },
      {
        id: 'tos-2',
        start: 10.2,
        end: 14.5,
        sourceText: 'I had to see you. Just one last time.',
        arabicText: 'كان يجب أن أراك. لمرة أخيرة فقط.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.98,
        chunkIndex: 1,
        speakerType: 'male',
        speakerTone: 'هادئ ومؤثر',
        voiceName: 'Fenrir'
      },
      {
        id: 'tos-3',
        start: 15.0,
        end: 20.2,
        sourceText: "You know they're looking for you. You shouldn't have come back.",
        arabicText: 'أنت تعلم أنهم يبحثون عنك في كل مكان. لم يكن ينبغي لك أن تعود.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.97,
        chunkIndex: 2,
        speakerType: 'female',
        speakerTone: 'قلقة ومحذرة',
        voiceName: 'Kore'
      },
      {
        id: 'tos-4',
        start: 21.0,
        end: 26.5,
        sourceText: "I don't care about them, Celia. None of that matters without you.",
        arabicText: 'أنا لم أعد أهتم بهم يا سيليا. لا شيء من ذلك يهم بدونك.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.99,
        chunkIndex: 3,
        speakerType: 'male',
        speakerTone: 'صادق وشغوف',
        voiceName: 'Fenrir'
      },
      {
        id: 'tos-5',
        start: 27.2,
        end: 33.0,
        sourceText: "- Look at your hands! What have you done to yourself?\n- I did what I had to do so we could survive!",
        arabicText: "- سيليا (أنثى): انظري إلى يديك! ما الذي فعلته بنفسك؟!\n- توم (ذكر): لقد فعلت ما كان محتماً عليّ فعله لنتمكن من النجاة!",
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار متزامن بين متحدثين)',
        confidence: 0.98,
        chunkIndex: 4,
        speakerType: 'female',
        speakerTone: 'مصدومة ومتحسرة',
        voiceName: 'Kore',
        isSimultaneous: true,
        speakerLines: [
          {
            speakerLabel: 'المتحدث الأول: سيليا (أنثى 👩)',
            speakerType: 'female',
            speakerTone: 'مصدومة ومتحسرة',
            sourceText: 'Look at your hands! What have you done to yourself?',
            arabicText: 'انظري إلى يديك! ما الذي فعلته بنفسك؟!'
          },
          {
            speakerLabel: 'المتحدث الثاني: توم (ذكر 👨)',
            speakerType: 'male',
            speakerTone: 'واثق وصادق',
            sourceText: 'I did what I had to do so we could survive!',
            arabicText: 'لقد فعلت ما كان محتماً عليّ فعله لنتمكن من النجاة!'
          }
        ]
      },
      {
        id: 'tos-6',
        start: 33.8,
        end: 39.5,
        sourceText: 'I did what I had to do so we could survive this.',
        arabicText: 'لقد فعلت ما كان محتماً عليّ فعله لنتمكن من النجاة من هذا.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.98,
        chunkIndex: 5,
        speakerType: 'male',
        speakerTone: 'واثق وجاد',
        voiceName: 'Fenrir'
      },
      {
        id: 'tos-7',
        start: 40.2,
        end: 46.0,
        sourceText: 'You chose the mechanical path over your own humanity.',
        arabicText: 'لقد اخترت المسار الآلي وتخليت عن إنسانيتك.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.97,
        chunkIndex: 6,
        speakerType: 'female',
        speakerTone: 'عاتبة وحزينة',
        voiceName: 'Kore'
      },
      {
        id: 'tos-8',
        start: 46.8,
        end: 51.5,
        sourceText: "I'm still me inside. I haven't changed.",
        arabicText: 'ما زلت أنا نفس الشخص من الداخل. لم أتغير.',
        sourceLang: 'en',
        dialect: 'Standard / Cinema (حوار درامي فصيح)',
        confidence: 0.99,
        chunkIndex: 7,
        speakerType: 'male',
        speakerTone: 'رجاء صادق وهادئ',
        voiceName: 'Fenrir'
      }
    ]
  },
  {
    id: 'multi-speaker-generations',
    title: 'الأجيال الأربعة (شيخ، طفل، أنثى، ذكر)',
    description: 'مشهد حواري متكامل يجسد النبرات الأربع: صوت الشيخ الوقور، صوت الطفل العفوي، صوت الأنثى المعبرة، وصوت الذكر الطبيعي.',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    duration: 38,
    segments: [
      {
        id: 'gen-0',
        start: 0.5,
        end: 6.5,
        sourceText: 'Listen closely, my children. Wisdom is not inherited; it is earned through patience.',
        arabicText: '(تنهيدة وقار عميقة... آه) أنصتوا إليّ يا أبنائي جَيّداً... فالحكمة لا تُورث، بل تُكتسب بالصبر والتأمل.',
        sourceLang: 'en',
        dialect: 'Classical Wisdom (فصحى وقورة حكيمة)',
        confidence: 0.99,
        chunkIndex: 0,
        speakerType: 'elder',
        speakerTone: 'وقور وحكيم، رنين عميق مع تنهيدات تأمل وآهات وقار الشيخ',
        voiceName: 'Charon'
      },
      {
        id: 'gen-1',
        start: 7.2,
        end: 13.8,
        sourceText: 'Grandpa, look! I built the entire tower by myself! Isn’t it super amazing?',
        arabicText: '(ضحكة طفولية وشهقة فرح) يا جدي انظر! لقد بنيت البرج بالكامل بنفسي! أليس مدهشاً ورائعاً جداً؟',
        sourceLang: 'en',
        dialect: 'Childish Joy (عفوية طفولية مرحة)',
        confidence: 0.98,
        chunkIndex: 1,
        speakerType: 'child',
        speakerTone: 'عفوي ومرح، طبقة صوت طفولية حماسية مع شهقات وضحكات طبيعية',
        voiceName: 'Zephyr'
      },
      {
        id: 'gen-2',
        start: 14.5,
        end: 22.0,
        sourceText: 'Careful sweetheart! Come sit near the fire, it’s getting cold outside.',
        arabicText: '(تنهيدة حنان أمومي) على رسلك يا حبيبي! تعال واجلس بقرب المدفأة، فالجو يزداد برودة في الخارج.',
        sourceLang: 'en',
        dialect: 'Warm Motherly (عاطفة أمومة دافئة)',
        confidence: 0.99,
        chunkIndex: 2,
        speakerType: 'female',
        speakerTone: 'دافئة وحنونة، نبرة أنثوية معبرة وتنهيدة رعاية أموية',
        voiceName: 'Kore'
      },
      {
        id: 'gen-3',
        start: 22.8,
        end: 30.5,
        sourceText: 'Don’t worry mother, the journey was long, but we’ve secured everything we need for the season.',
        arabicText: '(نَفَس اطمئنان رجولي) لا تقلقي يا أمي، كانت الرحلة شاقة وطويلة، لكننا أمّنا كل ما يلزمنا لهذا الموسم.',
        sourceLang: 'en',
        dialect: 'Strong Masculine (حديث رجولي واثق)',
        confidence: 0.97,
        chunkIndex: 3,
        speakerType: 'male',
        speakerTone: 'واثق ورجولي، نبرة طبيعية مطمئنة وتنهيدة ارتياح',
        voiceName: 'Fenrir'
      },
      {
        id: 'gen-4',
        start: 31.2,
        end: 37.5,
        sourceText: 'May peace and blessing remain in this home, always and forever.',
        arabicText: '(دعاء وتأثر خاشع... آه) بارك الله في هذا الجمع، ولتدم السكينة والطمأنينة في دارنا دائماً وأبداً.',
        sourceLang: 'en',
        dialect: 'Solemn Blessing (دعاء ووقار شيخ)',
        confidence: 0.99,
        chunkIndex: 4,
        speakerType: 'elder',
        speakerTone: 'خشوع وتأثر، صوت شيخ مسن مع آهات ورجاء روحي عميق',
        voiceName: 'Charon'
      }
    ]
  },
  {
    id: 'colloquial-slang-demo',
    title: 'Street Slang & Dialects (عامية ولهجات دارجة)',
    description: 'Demonstrating deep comprehension of informal slang, idioms, and colloquial speech translated to natural Arabic.',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    duration: 15,
    segments: [
      {
        id: 'slang-1',
        start: 1.0,
        end: 4.8,
        sourceText: "Yo, hold up man! That idea is totally wild, ain't gonna lie.",
        arabicText: 'مهلاً يا صاحبي! تلك الفكرة جنونية تماماً، لا أبالغ في ذلك.',
        sourceLang: 'en (Slang)',
        dialect: 'Colloquial Slang (عامية ولهجة شوارع)',
        confidence: 0.99,
        chunkIndex: 0,
        speakerType: 'male',
        speakerTone: 'شبابي حماسي عفوي',
        voiceName: 'Puck'
      },
      {
        id: 'slang-2',
        start: 5.2,
        end: 9.6,
        sourceText: "We gotta hit the road right now before things get messy, you feel me?",
        arabicText: 'علينا الانطلاق فوراً قبل أن تتعقد الأمور، هل تفهمني؟',
        sourceLang: 'en (Slang)',
        dialect: 'Colloquial Slang (عامية ولهجة شوارع)',
        confidence: 0.98,
        chunkIndex: 1,
        speakerType: 'male',
        speakerTone: 'مستعجل وجاد',
        voiceName: 'Puck'
      },
      {
        id: 'slang-3',
        start: 10.0,
        end: 14.5,
        sourceText: "Keep it real, we nailed this whole project from top to bottom!",
        arabicText: 'لنكن صريحين، لقد أتقنا هذا المشروع برمته من البداية إلى النهاية!',
        sourceLang: 'en (Slang)',
        dialect: 'Colloquial Slang (عامية ولهجة شوارع)',
        confidence: 0.97,
        chunkIndex: 2,
        speakerType: 'male',
        speakerTone: 'فخور ومبتهج',
        voiceName: 'Puck'
      }
    ]
  }
];
