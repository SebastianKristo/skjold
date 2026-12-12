/**
 * Skjold-appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre og panelet med tjenestene.
 *
 * Samme fil ligger i flere programmer (Backup, Stack, Notat, Skriv, Media web). Hold dem like.
 * Listen kommer fra serveren: GET /api/apps → {cloud_url, apps: [{id, name, color, url|null, her?}]}.
 * Lenkene åpnes i samme fane. En flis uten adresse er nedtonet.
 *
 * Bruk:
 *   import { lagAppvelgerKnapp } from './skjold-appvelger.js';
 *   topplinje.append(lagAppvelgerKnapp({ endepunkt: '/api/apps' }));
 *
 * Fargene kan overstyres med CSS-variablene --sav-kort, --sav-kort2, --sav-kort3, --sav-linje, --sav-tekst,
 * --sav-dempet, --sav-aksent-bg og --sav-skygge. Tema: «auto» (følger systemet), «mork» eller «lys».
 */

/** Logoene (72 px). Konto har ingen egen logo og tegnes som en enkel flis. */
const LOGO = {
  musikk: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUNChP+hHP+a1okFBqzVUv/cF3PW05OKCm5ZFltNzXtemmpS0KHSUQ2HCGYQz2aU0zYc2YcEBiFPDg8IibSY1bObWJbMjNmLi57Q0BAHyN1QDwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA24iaVAAAAgHRSTlP///////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANmRiT8AAAGcSURBVHja7ddtkoMgDAbg8KEIiFq1trv3P+hqx+lUlmBQpr98D/AMRAMB4MqVr0T1tbqdRYTqS14wdq+VOKM0s8I5Z0u6VrtDirYjX8PWdDLVclry11q20BxTPakFuy1l2YZtYkZC8d9liUBL7u0UK76y/low6FUwhULScDrE2IhDPAmqcKi4oHSoyAXJTJACZ3NA5dJSqjTnoVc/id7kgQAGmQkC0PdMEIja5IHmostM0Ly/LhPk7+84NO+vywTBkwRZvgtJGrS3oqH6rJFEoSYO+f9Si0J9FJr8v7tGoUekRoF+0/gFiUKhDmH4BSlKBJpCPdtFLm3vs62QC58iMnL568CKbho5anVsGPGKJJaTdhn9AjHRmcvbm3xY9BaR8QmWfkGq+KRlqVC1N1RTIbU3/DUFCWr3x+KSAnWE8V1RoIkyH+t9qKZN2v/KlF4g5KRM+hW3a4pBLSSkx6EakqI+HxKfrapTn1nOhqBqOPBi02Phv9d+D74gm81Ua1oHR/PTvJ+iRio4E9eM3CyrGeBshJaVFnDlyjfyB9GJFE38JKXnAAAAAElFTkSuQmCC',
  media: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEXco9lyX6NVLKDhpFNPIFXu2p6SXKvdkSoRAGY6DKCjkqzYaQ3Y0OecWNrLecMAAKo3Cpx/AH9FB6qrZCirnczjN2T/ZJHioJU+IFxaKDCDHlWZaEeqkH3uRlr/0D//4F0yCZImBXg5C6Hw6f749f4AAADzR2/upjH4hw3vuEwYAVr4lRnyx3DwVXIbAWeuZ+vl3PjwtjXyxFEEAH4kBXjx2I0mBHn8WYWpedPRp/MAAP+3du3xd5H2l64sFGg5FZGUSc+oe03Kl/PqmyQmBHg5C6M6C6WiWNulW+WvltHfdhb1Z4z2fAT+yDL/10uladapiWutlYz4p7b11HQ5C6TfhiTDhvXVtfDyZXn4h6adU9a5S6q9VLCpglqzhdjEZbrNmtbPxeTsPWjuh5cqDFglBXclBHgmBHc3C580C502Cp05DKQ5C6NPKppSMpeJdrfBttnrpsjoumz/52/55ZH/85L++Kk6J3BHNXpYSIZlRI9kSaiViLe7h+Syps/BXLWTvg/lAAAAgHRSTlP//////////wlb//////8DmQIh//////////////////7+/v//AP////////////////8EKP/O////Af///////////5Eqzv////////////////+O/////////////////////1t6tBApz3qz/////////////////////////8z+dzEAAANpSURBVHja7djpU9pAGAbwBUHFo7WevZslWZGAoBBQlKsKeGBrRSpqW+t9gHettWrtv953iViMCSQknzp9IEyGmf3NPvuBDC8iYp4Q0m7Lpuwaksra2osLi0HFTz8hSW1KyUoWF5egx2S3YK8xhV1Yfgv5SXLfXnP2k8U9ATRC9lJ2plaHsaf2gABohCTB0RF7KgkI7Gh3X5cD0v4u7GiEFHQ6IBXICCJJu37InoRqWd0OSFmC9vJGQPk9ZGMMiQ21GQO1obwxUB4xBuU/pBk6OGQY82EMbsxwA1fMHKsFurRamy7nAj2X9Scn9eZQbth8w67Vx7RDTefW8wDEmkEI3iiX4yDHV5qhuXNrIDDvdp9mTjKRk1woVIQ4dupAM3QWsLoplMlEVkOhsRAnpqVqPwn0/SwAjrsuEokslUPV+8lCpxTaoBDi/qZyPykUoJCzrgcgNDb2qxziBo5iGqB5t8/prNtYWgpTaJW7l9yVOgi/PJt3nzqVIeh3qAr68G3eTR2AwuFHCwujU1JIsZ8s5KgLd4fT8hDHrZlUQg6HoyEcVobk+z2AfCKUTi9+HR2dXZGF5PpJoDc+Co1/XEyn+4sQK+ewMv0k0HufDzbkqgJxLHzdGasGjY8DNDQEkJdCrEI4UwXoC4VcrlvI651YYVllCFeEnHfQb4CGFRn2OsqogPorQ/C7YsJYBdTQP9TfqwxxLUdRjxqob5pCn73e5WHZVlMXPJY4EuitCog7/sl7HjhS6LVz0OHqqwDB4URlmAfQu8HB8T4KdfcCNCmFOLbpBy/HKEO9AE1OxiVQp2yrBxC+D32SQmumqMJ2qkET5dDAdbEVZjRAM9PgrFNodkBEWPZGbIUZtZCDQs1lEH2VWmF1TxERcvXN3EKtywBB7lphlc817HkB1RpmAHq13ttV3zoRb6XVbi4qt5JCGHssDY4OS8dM8zPLetdzSzxujjYNHJs2xe1UlhC+l6cWnt+0bPI8vXCU56MX0RKDGVwhEsjjoZendEO/weqCsEH5l6GgMU4QJYyBEmjLGGgLCYZ0CwqIGNItAf+yBSMggQ4QtvU723SAQBp39Do7jeKQRe95BwVxyOLXKYHjLw2iBB3tdoTSIApOifhrPvFtPywvH9YJiRr6BRPCvWHdLbWlzQomtu4YQv4AJtH1lAj69g0AAAAASUVORK5CYII=',
  bilder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUWFhgdHSEiISUODg8AAADIZFKuSpBWoZHVrmDWtmibQohtfeLSql5Uno5jqqtwgeq3llQpKSzddlq2UJAWFhhdq6jgeFriwW4mJil1NWdho48nJyssHCtXY7AeHiEmJihOKEdodthrhdfDXHLguGYdHR0kJCc2NjcyNC5GeG1llcmpV0jbwnEWFhclJSUpLUQ9Q3FLiXyQeEcfHyEeHiEnJypPNCyISD2XUULQaW7Xc2nchlzei2EZGRkVFRYUFBUeICYpHh8lIh80NDQrQDswTEc3WFI+aWFJLShXSjNNWJhTXqZoOjN3ZD5+s5qJPHi7V3m9YE3CW4PWlFwAAH8fHy8wMDMzM0QrMEo2PGZISEhBSXtRfZFOjoFmMFt/RTpmnrqTR16Ibr2TtpSjoImvuYfasF7gh17knmUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACMAq0iAAAAgHRSTlP+/v7+AP///////////////yb//9D///+P///M///MeP//////KVoo//////+PEv////+Tsa//////////Wnex////Dv////////////////////8CEFoP//8O//////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB6dkuYAAAMsSURBVHjardiHcqpAFAbgBRQBUQOiIVGjiTUaa3rv7abn9t7L+z/B3aVLE2H/mTiZncznObubEQ+IqXkVizXfyAUycAiiIDeEmBGg/9L0UghbgBliQRZs0Iey9zt7OopVPrVCzXUyIAQcWRdMqFkgQxaEsiDokLcTgNElCL2N0JeatVMFKpPRCoIpI0iIzMAIEJIj9qVkNQaEAoaCgCSABgYGpgHk6H0pvYECloKABLAwKDj68oIIPBDh4hA4IADCVeRwWnej0V1rWshZzjXP1mosfx0V2uBZhucZlm9NBTk3elTjGRi+NpoCctlmcoZVIXaGDA2BsBDhcoNCQG6Xh4gMAfL88vKCtFdE3m5+3Tj2h2yXcJiAGZ6NQ1edOEyH9IFsfZHDRAomkWqdmNAJ+RSP+0hu0EUihSpKJZatFW3Ftdx6QjaHWFYhmGUNYtgZw4lveUCOQz8aGtA884dRoZeGE++4Qy63x6goNc+yqsOIJrQZDIK351yrB0E11dm1QBtBIPUi6iVBaJZVGsuLEwqyQfriZ+3cEMTyLC+aUOc4OESAs5QiIWgFSrsm9HQFJkPmav+T2doKuyvqULX6vTgZAsa/6ovFTDqdQ8ePIEZUoepjlqY5bq4YEAJHpUwmuZSGySmt5fN5cWf7kVbCcfScP2Q88IJBJgnTzkEoDSvay4vb1SytO1Cq+EGWR+eSAiXbKsTkd55p2uJ4lOQNLanQnvhMZ7MWxxcaW7pRIShBqPZ3O5sNDI0vDTQIblPu9+xeldYhToMqASG9t2TyW+5+5V+Vtjmep+Zcg/cok1Gb+8nuWCH4+sVFoRDkxvc/lhQLSve/9A1CP3MV1+uIIK+Pl/5AsZba7R/62XsoEyDU4uBmMblYel954LgHb2UyhKx3fdR7kSz6/RU1GQoUChNEYYIoTBClQQQWJzpEGVABi0NJQMbiUF3QIHA4YB8ICxgcSurBL8cYHKqLvq4T0R1QVwYI0Z0DZRLRW4voUIev1SFLiP0ec6S6PvaZWnI62iBKWIvQV906GuuVpXCOdNCzDesEWZqaAVK37pj6QaqxKk3ToNTdt4wP/wOzSlZCxI4yfgAAAABJRU5ErkJggg==',
  drive: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUZEhAQDAvjd13phWUAAADwpYntlnjTh3PnfWD0tJqSZVrNe2fTclvXloZcMSimeW+LXFErGharhHtpNip0VEyZcmlVLCKnSDHakn0OCwoaEhG1kIYWEg1nSkSyVDw2Ihu3ZlEPCgoaEhG1WkTLbFYOCwoaEhAaEhA4JyJyQjeSRDKRa2IOCwsPCwobEhEbFBH3u6BPJhxfSUObPikRDQtmLSHjnIQqAAAkJAA/MCtAGRBdRD5xLh+iPymyjYTngV8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADnOjA0AAAAgHRSTlP+/v//Af//////////////////////////0ND/FP////9vrv//rjGI/////y2NUHH/////Sv//Bgf/////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHZSWbQAAAJ0SURBVHja1djZkqIwFIDhHBFRoEFEUGxEQBZ3e6aX2aff/60GXBOgIJLczE/K8iZfJeHCMqh7y02O4QxRNwuPiXufjW7M8QHkhh3dInRowZyoAwG5IWpdiEHJDDE0S66Qy+RkknuGvoWIsfD7CUoRc2kOJYhDSQalPKC0i1hP+nre6IC4dEApHyhFIR8oRDM+ECemKsBjYAxtnvX1PFatJfgxesYatZZg+zzC+msZLSHDGpHNoeUJbfVCGlS9DhrIItuOy/0yoBGSra01esLSLb3cuEkCY7iVJRHvSZfL6atmSJafClVAstYIjYeyVID0YSkKaD4eStPswfOzmYVhImiC5sPT5CmWVJFvQz20XmeQMh3gfVRAgl774sAw1xtFUQYvJ+Hy+TJVykm1Lw6QaW4UVRqQiVWQ3QStVV8aiKT0EamFIqW0NSBGBkW+IhbrlQ9pvCLnEmQOmdGyDFU0ENdALAfBHT1B/lIVqZIMwNd0/3pZ0dKjhHoLfG7hjDTT9Ca+2KNqRZwR+athazlE5+QrwqYSA9k2PSQsLgcC562RKzpDQv4IvfpPobiiMiTQ1QBNJksO0JcHILUGggv0SQlBDfSeQ33mFYHxPtl4Qp8iQTXqIDAmr16fqgyCWmjj9TsUNUOvdFCnCdpwguD3H6/DY2sAPzd8VgSgdf5TKGqEFlFHzZ76ofaXxFzkVEhmRLMgG5/iVEJg2FpTNrExiNEeuLRHb3ygN9R1eDhO9ueYy972GbTjAbn5BULA7gTnu5GY1YmvtzUO60lfoR2T5OywG62YbV/Y1VjQclFOULysa0XdGBzqursgfgBz4mCHXR/+A5eqVwOyuexmAAAAAElFTkSuQmCC',
  kontor: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEWbVChXXmBTZJ5vraJoms8hGwyLakQhGg1bNBphnWcll2zR6OgiHA0sMCY0V6ZnTjCT1MjSr4YvOlk8UDo6QVdIddCGqteBzavbfUQsio6vl3LWklwpPoY7woxVAACIPRaCurbcdTkXEwkjHQ0oIA8AAABKdexCa+aIqPkRDgeXtfs9ZuRzmPZy1ar6uInyeDdji/L6p3BZg/KH2rX1h0Unp3Hx9vvsay1+ofn4lVZRxpWyxfjJ1/ra4/uL47vk6/qiu/ous3xnyZoUEAj+w5YpIA8lJQw7ZdktuYNOKBH2nWIUEwcoJydRupF1yqfQZy78sXwwSJONytOt28YTDggYGiQmN3BIaVBtSSzM59oSDwg3W84jl2tDXEWIhU2Xw+qmd0/HWiTOmGr0gT4SDwcVEQgaITsmHg4lHg0qIRApIQ8kLUs3VrgzeLREZs1ZiGx3OhlrmGxzktBrpm2QucqO5sGwVye45NDailPKpXgUDwkSEQceKU8dlmYmHg0lHg7CwduTAAAAgHRSTlP//////yv/Tv////+T//////////////////////8D/////v7+AP////7/////////////////////////////////0v/PD/////8W//////////+r//////9s////////////yI3/ttVxp////////////////////y1z//8uiW/gMqYAAASxSURBVHjardiJV9pYFAfgBwi466hV2876EpMIiIHIIiogjCAiKOJurXtd66ij1tHW/utzXx4kYTFB4XdyFJX7ee8l6vGhISUJ6+nZDFtzZs5OrQm1GinM6SsQBTtNlEP2NzAyZS+BEmfsm3OWUKHnGbaOzFiLkLUuB6QEhRLHbJ05TshQO3nMsPW8bSfQM9uAPA+h33+yDEPot18MaQlZT+ADps6LPUkjO9OQ2BGZrP6wP9FxYzo6RieNgU6QbsPq62IYZPgMjKnJvg3q6O3t3d5eg5hMpn8g19fbb4DYbUs2OzAgkYS778Ikd9La66GOLC0OhyVpaWdnZ2mpu1sKj6y9CoKd4O07qZglh8MRjTocRFsyscrS9CGMMct2mXY/hAvMSNZRDNEc/Razqa9j3hBiu7p2991u9y8jxaiQqgk3fQbQ+gf33yQqFLM4qiRqmdeD8LrMuLUdxSwCTRll1u3IRhVw/lOgJkETFRJMWKcjm7sQTxGKZUogjXYzj3VG8yhQjCixUCjTFAwGhSqpGE4LNZMXzL24uAhQKBTKjmRjGRckGKymlQ2nhZhdoix6PJ59gEba2to2ul3FBINlXlPpcAgTgV7Y5iFKAZL8fn9kAgghKggK51IwuiWlHCntwG29PkeduX0LdESgqMslTsCDqckJh6LJ/QlmChTLEVbCYPahAH20hDIE2hBEUYSeJiYjoEaAU3sz45KUQMwuhcY/tvyWCUlS1nJDINELEQXHxORUJOKPFCzTixBQaM4zBxl/aJmdDUl56RYMV4TO5eVAcwFXaKnnZQhugPG5cZKHf2enQ982vt2KUC1EJ6f8kSl5LoA5eVqXOK8HsYOyM1aA8v1eDsJznNclD+b3g+YVCfVOB4JfRohCYwBlAGoCxkHn4ogGg01FYULRK5btugzC64BABgGaDsFPGoEm4QWT1yRyMidHzOlDzYMyNHoN0ID0J4GcPCeSNRUGc3GU69GHUgsKNJvfuIWJRNKJ0+nk4BUjW/fTvrhzfYi5p1DLtG86n7+FAhcdjHRCli4WOrqc14cwOihCvnxbv1xDbmwyWBunibnDAGr+a+zg4CDwudXny1ia5Bqep4MJGsfbiQ0gduFgdHQ08Bk68v34yqulRNOkzwhi7kdlCBzfp3c8D/1w1dJjBOF1FXoPEE8srnCpuTw3hFIK9Ol9klfDKaIMrRhC7AKBbAT66uTLQy2eu8CGEIOKEOz6pXA5YwhfEWgXGoKOaKpIqzVAKZgtgFpaf7QmnYrk5Eu58xogFm6AwIKtpbW101kaFUuu1ADBkgKBhT2EukzmS6WppBbkK3ddBcJXAVnau0fIZjKZzRdbW8my1nI1QbCkAMke+qM5BX+yVr6cr+Y6L7Y03a3WBGEkK1egYDxMA9r3VeCotvVluLIoXgkxqatUipHrlcjcCuF+zeW+V9bEq0G06oXPy+8qv9SOjvDrUv1b4CNkxw2JHaXjjXDiaTR01AjoCP5df2wElCYHCJv1O0/0bGS5Xme5eFpT577jyrGPtS4pblUPotLL9c2lORrbJE0Nv/463Cw/rEtvHtJ7v0ZBfqrCaCCgHp+WD4drDY4vPz2m1er/AUvmM0qWyF1OAAAAAElFTkSuQmCC',
  skriv: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUREy0MDSIAAAEKCx2Ihv6Vl/57dfxyaP2wtv2Bff6lqf4mJGc6N6skJFO7wvz2yWwTFTJBPbRJRMeeo/4TFTEdHExFQ5ALDCEsJyxpXvkKCx5URzm3llcLDCE9OJDbs2PDyv7/0W8LCCUTFTMTFTJAPJOReEuoilMLCx4TFTJCRWgTEzEgHlY5MTA5Om9QS7FQUY1cWrRmVT6CbEeEiNOSmM7Ho13L0v8TFTMiHio+QWVIPTVqWEB4ZERvbdp3d9nBnlsNDR4KDB8MDCQMDCMeID01OFddUt5gWtNhZZJiYrhwdKx8gbHku2YPBx4LCyANDSIcHBwQEBsXF0UAJCQfIEMzGUx+gNefptahptass9/QqmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADO5RUsAAAAgHRSTlP+/gH+////////////////zf///xn//8z//83//5T/////F3WQ////cK7/Tv///////////////yf//////////0yRKlD///////////8hbr4J/wsH/wr//////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAuJHE8AAAMoSURBVHjarZiJdqIwFIZvjKLCoHQEpYBL1brUVutW2+m+77Pv8/7vMWERURAN6a9HEk7u5597CWIg5kru1CUJ1pYk1TvyLBpcTI0C4sJq8gIoEsZGffOC5DZEVluegQ4lYJB0OAXJTBxCkm3QzzYwqv7FAtWAWTUTdCixg8jkIFYHeAtLIEtvAZJk6MCbqANrzAyhNQoHq2uPdnZWk9ogreZkMh9WklZnGt2lJpO/d4g1iUj8M6lUJr9FVtLtuJKpkPf4lhH0UslYqrywcR4zrh5ZErST8ugDip7osRc0FiM7ek7N6TnyxHgvhk/xUSc3SvFzSo2iGdrnfdpHUTI94nO5HG9+5JwGP4pkKJfwK09tCcGvINA5vaFuIlBdaktPibgfE0/0qVPNxQN1/oPOEu7Gl6iLKWu2DERbt6dloD5l8c+Xgc4AUeY67SiePjtLz3qcQgmaRqa5PEDe06X6GcACl+ZspfuYqD/tcpxAUzYsJqdx6TwJxHkXlBSp6o96bqQNcg31EFX9sZIMBiUVygsSl7ikpSnI6ZUw5QWJ4cEOTW6boG2n8wCYdvVjIQgkYPobEvT8oB5EuGljcdMKLpmgktXcDCs9Wp7vjUXQBg6pPTLfaHZwGiZIud8kskFm616xSuYfjBw7yHzcdF6zBpEiiKII5hIB0hAUhNCSwdYja4iUXWVXFIhE0rA5yxQGwsL7OQk4ZHCoI2FjTgKKDHo3p8ggvAiy1xkVyKonBkXwSEE4JCb4pHMWz+mrqg9OT47V4O+GQvDpPV3fU61LyCGqg2Y5m93KZstNPQBVCATtDQ9esyTEaOjO96vDfwRy0Gw0D8jROPKFfIZigB1jK1u+MIwyiSk3T3X9pEHMXJweH5HUHR03yobfUhFuAhwNjYFKkq3qQ+PVnM0WMXMyDcZIVf0hN1ANTBJ2czVoGBfNhh6+lFChCrFi6AhsL3gczkFF8i/7YwExq1A1NxBa7KBP9t5IkZVTdDZZqgXmiTnbPtcaE+d6thFVZZhdUfZujVVbEU1pre8Lm3WxlobNywWvKzIYay3/rh/R5ZWmrc3BmnZ16Qn+DyCsT8kxUkNIAAAAAElFTkSuQmCC',
  notat: 'data:image/png;base64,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',
  stack: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUUFBboxGqJhn4AAAANDRGNioI1MzFORCxzcGq+oVoSEhUTExYTExUTExQrKigTExRsamSyl1QTExbauWQODhEAACpDOyhIRkRUUk5kYl2GckOji05yYjskJAD30XBuXjqBfncAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABFjO1BAAAAgHRSTlP+//8A////////SNWnLv9x//+a/yQG/////////wf///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMFACbQAAAGVSURBVHja7ZjbkoMgDEAjAraAF6r1Utvd/f+vXHW3LZJOsZpHz5NlhjMgNCaB+M4tzY2GD9AmT2+P6XB/UAY+Rxvliao1mglTuSKlYTVaPUUKNqHuoo2eP9MgSvVWkU5H0fkEmzmNIgUEqEFkKEQmhhRISCGnEeVgaEQGNI3opYa7vBp7jL4nky7Z/2DiUi/RFEw4sJ92HL2U0Qwrg6JCsBlCNMCvkceXDS6I+YgCwEaI+v174lIg0QHgiEXJLtpFu2iTiNGIhn+/vyTRAfTIU8pQlGyFB5PAk9IXXcIhsikOLt0UC5P+6GKvaz8SPPCbas5Lvu1sF/10PLKb7bdowp4LOp/BJJl/BG1oXxKdT9QDdOhOsCwgSvDVOwIc0H1ngXu0WCR20S7aRZtENRZZnFgOZKF4ZL980ZVDIwROLEMByUs8y+l70bJ50lxkC0J2PcvN5ZssPqTiwRpicTWypqghK7PICj+yUvRMVRzTleskDYQzZUuDrslC1/aha0TFcbX6jZ8q1KxbsSrcrBtZ0z58zv4FFHAdDaVhEQkAAAAASUVORK5CYII=',
  backup: 'data:image/png;base64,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',
  cloud: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEgAAABICAMAAABiM0N1AAABgFBMVEUUFRb29vILDA4zLB3KmD3bpUIiIiJXV1fExMHt7emhoZ5+fn04ODmlpaODg4Kbm5myhziAgH0jHxhKOyFkZGO6urjlrUOlfTXg4NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACiqVnjAAAAgHRSTlP/////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABKxF6wAAADfSURBVHja7ZbbDoIwDIbbAePUsXEQeP8ntYBojBAGJIZov5uGlXzpzf4VQBAE4fqozYMtysRqLs3NEJe662ouZG4NF22T3HeQGBELUJQiGoDKta2rAAxiSgoKbsZ+o6kSUzawL8VEqyCMojBQOuFPNhgupaco53+zabA30ThKxs1cRCIS0W+KnjGyJNoTI49gWxbtCDaAYojaFRFHbeEf2noe7FM0NXe9IWsiENGlRUsP5AER9chXDiYR8CXDno6IhiXC0ktEdlwijjOLTiOiL4rm1e88tXO1rPiCIPwhd9YCEb+Z4HitAAAAAElFTkSuQmCC',
};

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['stack', 'Stack'], ['backup', 'Backup'], ['cloud', 'Cloud'], ['konto', 'Konto'],
].map(([id, name]) => ({ id, name, url: null }));

const STIL = `
.sav-knapp{display:inline-grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;flex:none}
.sav-knapp:hover,.sav-knapp[aria-expanded="true"]{background:var(--sav-knapp-bg,rgba(127,127,127,.16))}
.sav-knapp:focus-visible{outline:2px solid #f0c46a;outline-offset:2px}
.sav-panel{--k:var(--sav-kort,#141415);--k2:var(--sav-kort2,#1b1b1d);--k3:var(--sav-kort3,#222225);--l:var(--sav-linje,#242426);
  --t:var(--sav-tekst,#f2f2ee);--d:var(--sav-dempet,#8b8b86);--a:var(--sav-aksent-bg,rgba(240,196,106,.16));--s:var(--sav-skygge,0 18px 50px rgba(0,0,0,.45));
  position:fixed;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px;border-radius:26px;
  background:var(--k);border:1px solid var(--l);box-shadow:var(--s);color:var(--t);font-family:Sora,system-ui,-apple-system,'Segoe UI',sans-serif;
  text-align:left;animation:sav-inn .12s ease-out}
.sav-panel[data-tema="lys"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);--l:var(--sav-linje,#e2e0d9);
  --t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));--s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}
@media (prefers-color-scheme:light){.sav-panel[data-tema="auto"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);
  --l:var(--sav-linje,#e2e0d9);--t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));
  --s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}}
@keyframes sav-inn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.sav-topp{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:18px;background:var(--k2)}
.sav-topp div{display:flex;flex-direction:column;line-height:1.35}
.sav-topp b{font-size:14.5px;font-weight:600}
.sav-topp small{font-size:12px;color:var(--d)}
.sav-prikk{flex:none;width:16px;height:16px;border-radius:50%;background:conic-gradient(from -36deg,#f0c46a 0 72deg,#e0705a 0 144deg,#b04a9a 0 216deg,#7a8cff 0 288deg,#5fb3a1 0)}
.sav-rutenett{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px;border-radius:18px;background:var(--k2)}
.sav-flis{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 4px 12px;border-radius:14px;color:var(--t);
  font-size:13px;font-weight:500;text-decoration:none;cursor:pointer;min-width:0}
.sav-flis span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sav-flis:hover{background:var(--k3)}
.sav-flis:focus-visible{outline:2px solid #f0c46a;outline-offset:-2px}
.sav-flis.her{background:var(--a)}
.sav-flis.av{opacity:.5;cursor:default}
.sav-flis.av:hover{background:none}
.sav-flis img,.sav-flis i{width:44px;height:44px;border-radius:12px;display:block}
.sav-flis i{background:linear-gradient(135deg,rgba(139,139,134,.45),#18181a 60%,#0b0b0c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);position:relative}
.sav-flis i::after{content:"";position:absolute;inset:0;background:no-repeat center/26px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='9 8 22 25' fill='none' stroke='%238b8b86' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5'/%3E%3C/svg%3E")}
.sav-fot{font-size:12.5px;line-height:1.5;color:var(--d);margin:10px 8px 4px}
`;

const RUTENETT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01"/></svg>';

function stil() {
  if (typeof document === 'undefined' || document.getElementById('skjold-appvelger-stil')) return;
  const s = document.createElement('style');
  s.id = 'skjold-appvelger-stil';
  s.textContent = STIL;
  document.head.append(s);
}

const el = (tag, attrs = {}, ...barn) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : String(v));
  e.append(...barn);
  return e;
};

const lagret = new Map();

/** Henter listen (huskes i ett minutt per endepunkt). */
async function hentListe(endepunkt, hent) {
  const l = lagret.get(endepunkt);
  if (l && Date.now() - l.at < 60_000) return l.svar;
  const svar = await (hent ? hent(endepunkt) : fetch(endepunkt, { credentials: 'same-origin', headers: { accept: 'application/json' } }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }));
  lagret.set(endepunkt, { at: Date.now(), svar });
  return svar;
}

/** Bygger panelet for en liste. */
function panel(svar, valg, lukk) {
  const apps = Array.isArray(svar?.apps) && svar.apps.length ? svar.apps : STANDARD;
  const p = el('div', { class: 'sav-panel', role: 'dialog', 'aria-label': 'Skjold-tjenestene', 'data-tema': (typeof valg.tema === 'function' ? valg.tema() : valg.tema) || 'auto' });
  p.append(el('div', { class: 'sav-topp' }, el('span', { class: 'sav-prikk' }),
    el('div', {}, el('b', {}, 'Skjold-tjenestene'), el('small', {}, svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : 'Henter …'))));
  const rutenett = el('div', { class: 'sav-rutenett' });
  for (const a of apps) {
    const bilde = LOGO[a.id] ? el('img', { src: LOGO[a.id], alt: '', width: 44, height: 44 }) : el('i', { 'aria-hidden': 'true' });
    const navn = el('span', {}, a.name || a.id);
    if (a.url) {
      const lenke = el('a', { class: `sav-flis${a.her ? ' her' : ''}`, href: a.url, title: a.description, 'aria-current': a.her ? 'page' : undefined }, bilde, navn);
      lenke.addEventListener('click', (e) => {
        if (valg.åpne) {
          e.preventDefault();
          lukk();
          valg.åpne(a);
        } else if (a.her) {
          // Tjenesten man står i: bare lukk panelet.
          e.preventDefault();
          lukk();
        }
      });
      rutenett.append(lenke);
    } else {
      rutenett.append(el('span', { class: 'sav-flis av', title: a.description ? `${a.description} – ikke tilgjengelig herfra` : undefined }, bilde, navn));
    }
  }
  p.append(rutenett);
  if (svar && !svar.cloud_url) p.append(el('p', { class: 'sav-fot' }, valg.fot || 'Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.'));
  return p;
}

/**
 * Lager rutenettknappen. Valg:
 * - endepunkt: adressen til listen (standard /api/apps)
 * - hent(endepunkt): egen henting (f.eks. med token); gir svaret som JSON
 * - åpne(app): eget valg for å åpne en tjeneste (standard: vanlig lenke i samme fane)
 * - tema: 'auto' | 'mork' | 'lys', eller en funksjon som gir et av dem (leses hver gang panelet åpnes)
 * - klasse: ekstra CSS-klasse på knappen
 * - fot: teksten nederst når serveren ikke er koblet til Skjold Cloud
 */
export function lagAppvelgerKnapp(valg = {}) {
  stil();
  const endepunkt = valg.endepunkt || '/api/apps';
  const knapp = el('button', { type: 'button', class: `sav-knapp${valg.klasse ? ` ${valg.klasse}` : ''}`, title: 'Skjold-tjenestene', 'aria-label': 'Skjold-tjenestene', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  knapp.innerHTML = RUTENETT;
  let åpen = null;
  let svar = null;
  const plasser = () => {
    if (!åpen) return;
    const r = knapp.getBoundingClientRect();
    const bredde = Math.min(340, window.innerWidth - 24);
    åpen.style.top = `${Math.round(r.bottom + 8)}px`;
    åpen.style.left = `${Math.round(Math.max(12, Math.min(r.right - bredde, window.innerWidth - bredde - 12)))}px`;
  };
  // Det som står i panelet nå (JSON), så vi bare tegner på nytt når lista faktisk er endret.
  let vist = '';
  const vis = () => {
    const nøkkel = JSON.stringify(svar);
    if (åpen && nøkkel === vist) return;
    const ny = panel(svar, valg, lukk);
    // Et panel som byttes ut mens det er åpent, skal ikke spille av åpne-animasjonen igjen (ga et lite hakk).
    if (åpen) { ny.style.animation = 'none'; åpen.replaceWith(ny); }
    else document.body.append(ny);
    åpen = ny;
    vist = nøkkel;
    plasser();
  };
  // Hent lista i forkant (når nettleseren er ledig), så den er klar første gang knappen trykkes.
  let forhånd = null;
  const hentForhånd = () => {
    if (forhånd) return forhånd;
    forhånd = hentListe(endepunkt, valg.hent).then((s) => { svar = s; return s; }).catch(() => null);
    return forhånd;
  };
  if (typeof window !== 'undefined') (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => void hentForhånd());
  const tast = (e) => {
    if (e.key === 'Escape') {
      lukk();
      knapp.focus();
    }
  };
  const klikk = (e) => {
    if (åpen && !åpen.contains(e.target) && !knapp.contains(e.target)) lukk();
  };
  function lukk() {
    if (!åpen) return;
    åpen.remove();
    åpen = null;
    vist = '';
    knapp.setAttribute('aria-expanded', 'false');
    window.removeEventListener('keydown', tast);
    window.removeEventListener('mousedown', klikk, true);
    window.removeEventListener('touchstart', klikk, true);
    window.removeEventListener('resize', plasser);
  }
  function åpne() {
    knapp.setAttribute('aria-expanded', 'true');
    vis();
    window.addEventListener('keydown', tast);
    window.addEventListener('mousedown', klikk, true);
    window.addEventListener('touchstart', klikk, true);
    window.addEventListener('resize', plasser);
    // Henter alltid på nytt (adressene kan ha endret seg), men tegner bare om svaret er annerledes.
    hentListe(endepunkt, valg.hent)
      .then((s) => (svar = s))
      .catch(() => { if (!svar) svar = { cloud_url: null, apps: STANDARD }; })
      .then(() => åpen && vis());
  }
  knapp.addEventListener('click', () => (åpen ? lukk() : åpne()));
  knapp.lukk = lukk;
  return knapp;
}

export default lagAppvelgerKnapp;
